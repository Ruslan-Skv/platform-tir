import type { TemplateLayer } from '../document/types';
import { type PixelRect, clipPixelRect, outwardRect } from '../lib/canvas-draw';
import { parseHexColor } from '../lib/color-utils';
import type { TemplateRect } from '../lib/photo-template.types';
import {
  type PixelSize,
  type ZoneCoverMaterial,
  pickZoneCoverMaterial,
} from '../lib/pixel-material';
import { isAxisAligned } from './layer-geometry';

/** Что закрасить в картинке: прямоугольник холста и материал — как вокруг или свой цвет. */
export interface PictureBackdrop {
  rect: TemplateRect;
  fill: 'match' | 'color';
  color?: string;
}

export interface RectFill {
  /** Пиксельные координаты внутри картинки-слоя */
  rect: PixelRect;
  material: ZoneCoverMaterial;
}

/** Пересекаются ли прямоугольники двух слоёв — без учёта поворота. */
function rectsOverlap(a: TemplateRect, b: TemplateRect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

/**
 * Индекс картинки, которую чистит подложка слоя: ближайшая картинка ниже,
 * пока по пути не встретилось место под фото. null — подложке чистить нечего:
 * картинки нет либо слой лежит мимо неё.
 */
export function findBackdropTarget(
  layers: readonly TemplateLayer[],
  layerIndex: number
): number | null {
  const layer = layers[layerIndex];
  for (let i = layerIndex - 1; i >= 0; i -= 1) {
    const below = layers[i];
    if (below.type === 'picture') {
      // у повёрнутых прямоугольники не сравнить — считаем, что слой попадает на картинку
      const aside =
        isAxisAligned(layer.rotation) &&
        isAxisAligned(below.rotation) &&
        !rectsOverlap(layer, below);
      return aside ? null : i;
    }
    if (below.type === 'photo') return null;
  }
  return null;
}

/**
 * Подложки, которые нужно нанести на картинку layers[pictureIndex] до её отрисовки:
 * их выставили видимые слои непосредственно над ней — до следующей картинки или места под фото.
 * Поворот мешает пересчитать прямоугольник в координаты картинки, поэтому для повёрнутых
 * пар подложка не действует.
 */
export function collectPictureBackdrops(
  layers: readonly TemplateLayer[],
  pictureIndex: number
): PictureBackdrop[] {
  const picture = layers[pictureIndex];
  if (!picture || picture.type !== 'picture' || picture.rotation !== 0) return [];

  const backdrops: PictureBackdrop[] = [];
  for (let i = pictureIndex + 1; i < layers.length; i += 1) {
    const layer = layers[i];
    if (layer.type === 'picture' || layer.type === 'photo') break;
    if (!layer.visible || layer.rotation !== 0) continue;
    if (layer.backdrop.type === 'none') continue;
    backdrops.push(
      layer.backdrop.type === 'color'
        ? { rect: layerRect(layer), fill: 'color', color: layer.backdrop.color }
        : { rect: layerRect(layer), fill: 'match' }
    );
  }
  return backdrops;
}

function layerRect(layer: TemplateLayer): TemplateRect {
  return { x: layer.x, y: layer.y, width: layer.width, height: layer.height };
}

/** Прямоугольник холста в пикселях картинки-слоя; null — не пересекается с ней. */
export function toPicturePixels(
  rect: TemplateRect,
  picture: TemplateRect,
  scale: number,
  size: PixelSize
): PixelRect | null {
  const local = outwardRect(
    { x: rect.x - picture.x, y: rect.y - picture.y, width: rect.width, height: rect.height },
    scale
  );
  const clipped = clipPixelRect(local, size);
  return clipped.width > 0 && clipped.height > 0 ? clipped : null;
}

/** Материалы подложек — по нетронутым пикселям картинки, чтобы подложки не влияли друг на друга. */
export function resolveBackdropFills(
  data: Uint8ClampedArray,
  size: PixelSize,
  picture: TemplateRect,
  scale: number,
  backdrops: readonly PictureBackdrop[]
): RectFill[] {
  const fills: RectFill[] = [];
  for (const backdrop of backdrops) {
    const rect = toPicturePixels(backdrop.rect, picture, scale, size);
    if (!rect) continue;
    const own = backdrop.fill === 'color' ? parseHexColor(backdrop.color) : null;
    fills.push({
      rect,
      material: own
        ? { r: own[0], g: own[1], b: own[2], a: 255 }
        : pickZoneCoverMaterial(data, size, rect),
    });
  }
  return fills;
}

/** Заменяет пиксели картинки материалом подложки — вместе с прозрачностью, а не поверх. */
export function applyRectFills(
  data: Uint8ClampedArray,
  size: PixelSize,
  fills: readonly RectFill[]
): void {
  for (const { rect, material } of fills) {
    for (let y = rect.y; y < rect.y + rect.height; y += 1) {
      for (let x = rect.x; x < rect.x + rect.width; x += 1) {
        const i = (y * size.width + x) * 4;
        data[i] = material.r;
        data[i + 1] = material.g;
        data[i + 2] = material.b;
        data[i + 3] = material.a;
      }
    }
  }
}
