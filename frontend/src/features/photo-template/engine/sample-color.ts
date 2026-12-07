import { type PixelRect, drawImageFit } from '../lib/canvas-draw';
import { rgbToHex } from '../lib/color-utils';

/**
 * Точка холста → пиксель исходной картинки слоя (без подложек и замен цветов).
 * null — точка вне слоя или вне картинки (слой «вписан» и оставил поля).
 */
export function picturePixelAt(
  layer: { x: number; y: number; width: number; height: number; fit: 'contain' | 'cover' },
  image: { width: number; height: number },
  point: { x: number; y: number }
): { x: number; y: number } | null {
  if (!(image.width > 0 && image.height > 0)) return null;
  // за границами слоя картинки не видно, даже если она «заполняет» с запасом
  if (
    point.x < layer.x ||
    point.y < layer.y ||
    point.x >= layer.x + layer.width ||
    point.y >= layer.y + layer.height
  ) {
    return null;
  }
  const scale =
    layer.fit === 'cover'
      ? Math.max(layer.width / image.width, layer.height / image.height)
      : Math.min(layer.width / image.width, layer.height / image.height);
  // картинка стоит по центру слоя
  const offsetX = layer.x + (layer.width - image.width * scale) / 2;
  const offsetY = layer.y + (layer.height - image.height * scale) / 2;
  const x = Math.floor((point.x - offsetX) / scale);
  const y = Math.floor((point.y - offsetY) / scale);
  if (x < 0 || y < 0 || x >= image.width || y >= image.height) return null;
  return { x, y };
}

const contextCache = new WeakMap<HTMLImageElement, CanvasRenderingContext2D>();

/** Контекст с нетронутой картинкой в её исходном размере — читаем из него цвета пипеткой. */
function imageContext(image: HTMLImageElement): CanvasRenderingContext2D | null {
  const cached = contextCache.get(image);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, image.naturalWidth);
  canvas.height = Math.max(1, image.naturalHeight);
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  const box: PixelRect = { x: 0, y: 0, width: canvas.width, height: canvas.height };
  drawImageFit(g, image, box, 'contain');
  contextCache.set(image, g);
  return g;
}

/** Цвет пикселя исходной картинки слоя в точке холста; null — взять цвет с готового кадра. */
export function samplePictureColor(
  image: HTMLImageElement,
  pixel: { x: number; y: number }
): string | null {
  try {
    const g = imageContext(image);
    if (!g) return null;
    const data = g.getImageData(pixel.x, pixel.y, 1, 1).data;
    // прозрачное место картинки цвета не задаёт
    if (data[3] === 0) return null;
    return rgbToHex([data[0], data[1], data[2]]);
  } catch {
    return null;
  }
}
