/**
 * Уменьшение снимка на клиенте перед загрузкой: телефоны снимают по 5–15 МБ,
 * а для фотоотчёта и превью хватает 2048px по длинной стороне. Сервер всё равно
 * нормализует файл (EXIF-поворот, без геометок) — здесь только экономим трафик.
 */

/** Крупнее этого — снимок уменьшается; мелкие файлы уходят как есть. */
export const IMAGE_UPLOAD_DOWNSCALE_THRESHOLD_BYTES = 1.5 * 1024 * 1024;
export const IMAGE_UPLOAD_MAX_SIDE = 2048;
const JPEG_QUALITY = 0.85;

type ImageSource = {
  width: number;
  height: number;
  /** Рисует снимок во весь холст (масштаб — на стороне холста). */
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void;
  close: () => void;
};

function loadImageSource(file: Blob): Promise<ImageSource> {
  return new Promise<ImageSource>((resolve, reject) => {
    const fallback = () => {
      // <img>: браузер сам применяет EXIF-ориентацию при отрисовке на холст
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () =>
        resolve({
          width: img.naturalWidth,
          height: img.naturalHeight,
          draw: (ctx, width, height) => ctx.drawImage(img, 0, 0, width, height),
          close: () => URL.revokeObjectURL(url),
        });
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Не удалось прочитать изображение'));
      };
      img.src = url;
    };
    if (typeof createImageBitmap !== 'function') {
      fallback();
      return;
    }
    // from-image: EXIF-поворот снимка с телефона учитывается
    createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions)
      .then((bitmap) =>
        resolve({
          width: bitmap.width,
          height: bitmap.height,
          draw: (ctx, width, height) => ctx.drawImage(bitmap, 0, 0, width, height),
          close: () => bitmap.close(),
        })
      )
      .catch(fallback);
  });
}

/** «Кухня.PNG» → «Кухня.jpg»; имя без расширения — «Кухня.jpg». */
export function withJpegExtension(name: string): string {
  const base = name.replace(/\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i, '');
  return `${base || 'photo'}.jpg`;
}

/**
 * Возвращает уменьшенную JPEG-копию файла либо исходный файл, если уменьшать
 * не нужно (мелкий) или не получилось (формат браузер не декодирует — тогда
 * понятную ошибку даст сервер).
 */
export async function downscaleImageFile(file: File): Promise<File> {
  if (file.size <= IMAGE_UPLOAD_DOWNSCALE_THRESHOLD_BYTES || typeof document === 'undefined') {
    return file;
  }
  try {
    const source = await loadImageSource(file);
    try {
      const scale = Math.min(1, IMAGE_UPLOAD_MAX_SIDE / Math.max(source.width, source.height));
      const width = Math.max(1, Math.round(source.width * scale));
      const height = Math.max(1, Math.round(source.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return file;
      // Прозрачность PNG заливаем белым: в JPEG её нет, иначе фон станет чёрным
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      source.draw(ctx, width, height);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY)
      );
      // После перекодирования файл не уменьшился — оставляем оригинал
      if (!blob || blob.size >= file.size) return file;
      return new File([blob], withJpegExtension(file.name), {
        type: 'image/jpeg',
        lastModified: file.lastModified,
      });
    } finally {
      source.close();
    }
  } catch {
    return file;
  }
}
