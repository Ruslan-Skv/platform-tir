import {
  IMAGE_UPLOAD_DOWNSCALE_THRESHOLD_BYTES,
  downscaleImageFile,
  withJpegExtension,
} from './downscaleImageFile';

const originalCreateImageBitmap = globalThis.createImageBitmap;

type BitmapMock = { width: number; height: number; close: jest.Mock };

// jsdom не считает байты содержимого — размер задаём вручную
function fileOfSize(name: string, size: number, type = 'image/jpeg'): File {
  const file = new File([new Uint8Array(1)], name, { type, lastModified: 1700000000000 });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

describe('downscaleImageFile', () => {
  let bitmaps: BitmapMock[];
  let canvases: Array<{
    canvas: HTMLCanvasElement;
    ctx: { fillRect: jest.Mock; drawImage: jest.Mock };
  }>;
  /** Размер «снимка» из createImageBitmap. */
  let bitmapSize: { width: number; height: number };
  /** Чем отвечает canvas.toBlob в следующем вызове. */
  let toBlobResult: Blob | null;
  /** null — браузер не дал 2d-контекст. */
  let contextAvailable: boolean;
  /** Ошибка — createImageBitmap отклоняет (например, HEIC). */
  let bitmapFailure: Error | null;

  beforeEach(() => {
    bitmaps = [];
    canvases = [];
    bitmapSize = { width: 4000, height: 3000 };
    toBlobResult = new Blob([new Uint8Array(1)], { type: 'image/jpeg' });
    contextAvailable = true;
    bitmapFailure = null;

    Object.defineProperty(globalThis, 'createImageBitmap', {
      configurable: true,
      writable: true,
      value: jest.fn(async (file: Blob) => {
        if (bitmapFailure) throw bitmapFailure;
        expect(file).toBeInstanceOf(Blob);
        const bitmap = { ...bitmapSize, close: jest.fn() };
        bitmaps.push(bitmap);
        return bitmap;
      }),
    });

    const realCreateElement = document.createElement.bind(document);
    jest.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
      if (String(tagName).toLowerCase() !== 'canvas') return realCreateElement(tagName);
      const canvas = realCreateElement('canvas');
      const ctx = { fillRect: jest.fn(), drawImage: jest.fn() };
      canvases.push({ canvas, ctx });
      jest
        .spyOn(canvas, 'getContext')
        .mockImplementation(() => (contextAvailable ? (ctx as never) : null));
      jest
        .spyOn(canvas, 'toBlob')
        .mockImplementation((callback: BlobCallback) => callback(toBlobResult));
      return canvas;
    }) as typeof document.createElement);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    Object.defineProperty(globalThis, 'createImageBitmap', {
      configurable: true,
      writable: true,
      value: originalCreateImageBitmap,
    });
  });

  it('мелкий файл возвращается как есть — без декодирования', async () => {
    const file = fileOfSize('маленький.jpg', IMAGE_UPLOAD_DOWNSCALE_THRESHOLD_BYTES);
    const result = await downscaleImageFile(file);
    expect(result).toBe(file);
    expect(createImageBitmap).not.toHaveBeenCalled();
  });

  it('крупный снимок перекодируется в JPEG не длиннее 2048px, исходник закрывается', async () => {
    const file = fileOfSize('Кухня.PNG', 8 * 1024 * 1024, 'image/png');
    const result = await downscaleImageFile(file);
    expect(createImageBitmap).toHaveBeenCalledWith(file, { imageOrientation: 'from-image' });
    expect(canvases[0]!.canvas.width).toBe(2048);
    expect(canvases[0]!.canvas.height).toBe(1536);
    expect(canvases[0]!.ctx.drawImage).toHaveBeenCalledTimes(1);
    // Прозрачность залита белым до отрисовки
    expect(canvases[0]!.ctx.fillRect).toHaveBeenCalledWith(0, 0, 2048, 1536);
    expect(bitmaps[0]!.close).toHaveBeenCalled();
    expect(result).not.toBe(file);
    expect(result.name).toBe('Кухня.jpg');
    expect(result.type).toBe('image/jpeg');
    expect(result.lastModified).toBe(1700000000000);
  });

  it('портретный снимок уменьшается по длинной стороне, маленький по размеру пикселей — не растягивается', async () => {
    bitmapSize = { width: 3000, height: 4000 };
    await downscaleImageFile(fileOfSize('портрет.jpg', 5 * 1024 * 1024));
    expect(canvases[0]!.canvas.width).toBe(1536);
    expect(canvases[0]!.canvas.height).toBe(2048);
    expect(bitmaps[0]!.close).toHaveBeenCalled();

    canvases.length = 0;
    bitmapSize = { width: 1024, height: 768 };
    await downscaleImageFile(fileOfSize('плотный-но-маленький.png', 3 * 1024 * 1024, 'image/png'));
    expect(canvases[0]!.canvas.width).toBe(1024);
    expect(canvases[0]!.canvas.height).toBe(768);
  });

  it('если перекодировка не уменьшила файл — остаётся оригинал', async () => {
    toBlobResult = new Blob([new Uint8Array(3 * 1024 * 1024)], { type: 'image/jpeg' });
    const file = fileOfSize('уже-сжатый.jpg', 2 * 1024 * 1024);
    const result = await downscaleImageFile(file);
    expect(result).toBe(file);
    expect(bitmaps[0]!.close).toHaveBeenCalled();
  });

  it('нет 2d-контекста — исходный файл, bitmap закрыт', async () => {
    contextAvailable = false;
    const file = fileOfSize('кухня.jpg', 4 * 1024 * 1024);
    expect(await downscaleImageFile(file)).toBe(file);
    expect(bitmaps[0]!.close).toHaveBeenCalled();
  });

  it('toBlob вернул null — исходный файл', async () => {
    toBlobResult = null;
    const file = fileOfSize('кухня.jpg', 4 * 1024 * 1024);
    expect(await downscaleImageFile(file)).toBe(file);
  });

  it('не декодируется (HEIC) — исходный файл без исключения', async () => {
    bitmapFailure = new Error('The source image could not be decoded');
    // Fallback на <img>: в jsdom загрузки нет — имитируем ошибку и подменяем object URL
    const originalImage = globalThis.Image;
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    const revoked: string[] = [];
    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 0;
      naturalHeight = 0;
      set src(_value: string) {
        queueMicrotask(() => this.onerror?.());
      }
    }
    Object.defineProperty(globalThis, 'Image', {
      configurable: true,
      writable: true,
      value: FakeImage,
    });
    URL.createObjectURL = jest.fn(() => 'blob:mock');
    URL.revokeObjectURL = jest.fn((url: string) => {
      revoked.push(url);
    });
    try {
      const file = fileOfSize('IMG_0001.HEIC', 4 * 1024 * 1024, 'image/heic');
      expect(await downscaleImageFile(file)).toBe(file);
    } finally {
      Object.defineProperty(globalThis, 'Image', {
        configurable: true,
        writable: true,
        value: originalImage,
      });
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
    }
    expect(revoked).toEqual(['blob:mock']);
  });
});

describe('withJpegExtension', () => {
  it('заменяет графическое расширение и добавляет его к имени без расширения', () => {
    expect(withJpegExtension('Кухня.PNG')).toBe('Кухня.jpg');
    expect(withJpegExtension('photo.jpeg')).toBe('photo.jpg');
    expect(withJpegExtension('IMG_0001.HEIC')).toBe('IMG_0001.jpg');
    expect(withJpegExtension('scan')).toBe('scan.jpg');
    expect(withJpegExtension('')).toBe('photo.jpg');
  });
});
