import { type PhotoSource, photoSourceSize } from '@/features/photo-template/lib/photo-source';

export function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

/** Контекст 2D; read — пиксели будут читаться и писаться (canvas остаётся в памяти, без видеоускорения). */
export function canvasContext(
  canvas: HTMLCanvasElement,
  options: { read?: boolean } = {}
): CanvasRenderingContext2D {
  const context = canvas.getContext('2d', options.read ? { willReadFrequently: true } : undefined);
  if (!context) throw new Error('Canvas 2D недоступен в этом браузере');
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  return context;
}

/**
 * Уменьшает картинку шагами по два, пока она остаётся не меньше целевого размера:
 * крупное уменьшение в один проход даёт лесенки и муар.
 * Возвращает уменьшенную копию и её долю от исходного размера.
 */
export function reduceByHalving(
  source: PhotoSource,
  targetScale: number
): { image: PhotoSource; factor: number } {
  const size = photoSourceSize(source);
  let image = source;
  let factor = 1;
  while (factor / 2 >= targetScale && size.width * factor > 2 && size.height * factor > 2) {
    factor /= 2;
    const step = createCanvas(size.width * factor, size.height * factor);
    canvasContext(step).drawImage(image, 0, 0, step.width, step.height);
    image = step;
  }
  return { image, factor };
}

/** Уменьшенная копия картинки заданного размера. */
export function drawReduced(source: PhotoSource, width: number, height: number): HTMLCanvasElement {
  const size = photoSourceSize(source);
  const { image } = reduceByHalving(source, Math.max(width / size.width, height / size.height));
  const result = createCanvas(width, height);
  canvasContext(result).drawImage(image, 0, 0, result.width, result.height);
  return result;
}

/** Картинка в файле; браузер может не уметь кодировать заданный формат — тогда вернёт PNG. */
export function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Не удалось получить изображение из canvas'));
      },
      type,
      quality
    );
  });
}
