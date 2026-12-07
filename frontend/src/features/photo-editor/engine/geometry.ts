import type { ResizeHandle } from '@/features/photo-template/engine/layer-geometry';

import { FULL_RECT, STRAIGHTEN_LIMIT, cropFormat } from '../model/photo-edit.defaults';
import type {
  CropFormatId,
  PhotoEdit,
  PhotoRotation,
  RelativeRect,
} from '../model/photo-edit.types';

export interface Size {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/** Прямоугольник в пикселях — при любом масштабе одного и того же изображения */
export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Меньше этого кадр не сжимается — px при текущем масштабе показа */
export const MIN_CROP_PX = 8;
/** Наклон меньше этого считается нулевым */
const ZERO_ANGLE = 1e-4;

export function orientedSize(size: Size, rotation: PhotoRotation): Size {
  return rotation === 90 || rotation === 270
    ? { width: size.height, height: size.width }
    : { width: size.width, height: size.height };
}

/** Охватывающий прямоугольник снимка, повёрнутого на небольшой угол. */
export function straightenedSize(size: Size, degrees: number): Size {
  const rad = (Math.abs(degrees) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    width: size.width * cos + size.height * sin,
    height: size.width * sin + size.height * cos,
  };
}

/** Наибольший наклон, при котором внутри наклонённого снимка ещё помещается прямоугольный кадр. */
export function straightenLimit(aspect: number): number {
  if (!(aspect > 0) || !Number.isFinite(aspect)) return 0;
  const narrow = Math.min(aspect, 1 / aspect);
  const degrees = (Math.atan(narrow) * 180) / Math.PI;
  return Math.max(0, Math.min(STRAIGHTEN_LIMIT, degrees));
}

/**
 * Наибольший прямоугольник с горизонтальными сторонами внутри наклонённого снимка —
 * доли охватывающего прямоугольника. В нём нет пустых углов, поэтому он и есть автокадр.
 */
export function straightenInnerRect(degrees: number, aspect: number): RelativeRect {
  const rad = (Math.abs(degrees) * Math.PI) / 180;
  if (rad < ZERO_ANGLE) return FULL_RECT;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cos2 = cos * cos - sin * sin;
  // размеры — в единицах высоты снимка
  const width = (aspect * cos - sin) / cos2;
  const height = (cos - aspect * sin) / cos2;
  const outerWidth = aspect * cos + sin;
  const outerHeight = aspect * sin + cos;
  // так далеко за пределы пропорций наклон не заходит — предел ставит straightenLimit
  if (!(width > 0) || !(height > 0)) return FULL_RECT;
  return {
    x: (outerWidth - width) / 2 / outerWidth,
    y: (outerHeight - height) / 2 / outerHeight,
    width: width / outerWidth,
    height: height / outerHeight,
  };
}

/** Прямоугольник целиком внутри изображения, не меньше минимума. */
export function normalizeRect(rect: RelativeRect): RelativeRect {
  const width = Math.min(1, Math.max(0.01, rect.width));
  const height = Math.min(1, Math.max(0.01, rect.height));
  return {
    x: Math.min(1 - width, Math.max(0, rect.x)),
    y: Math.min(1 - height, Math.max(0, rect.y)),
    width,
    height,
  };
}

export interface PhotoGeometry {
  /** Снимок после поворота на прямой угол (отражение размеров не меняет) */
  oriented: Size;
  /** Выпрямленный снимок — охватывающий прямоугольник */
  straightened: Size;
  /** Автокадр: наибольший прямоугольник без пустых углов */
  inner: RelativeRect;
  /** Кадр — доли выпрямленного снимка */
  crop: RelativeRect;
  /** Готовый кадр в пикселях исходника */
  frame: Size;
}

/** Всё, что нужно для сборки кадра: считается из размера исходника и правок. */
export function photoGeometry(source: Size, edit: PhotoEdit): PhotoGeometry {
  const oriented = orientedSize(source, edit.rotation);
  const straightened = straightenedSize(oriented, edit.straighten);
  const inner = straightenInnerRect(edit.straighten, oriented.width / oriented.height);
  const crop = edit.crop ? normalizeRect(edit.crop) : inner;
  return {
    oriented,
    straightened,
    inner,
    crop,
    frame: {
      width: crop.width * straightened.width,
      height: crop.height * straightened.height,
    },
  };
}

export function rectFromRelative(rect: RelativeRect, size: Size): CropRect {
  return {
    x: rect.x * size.width,
    y: rect.y * size.height,
    width: rect.width * size.width,
    height: rect.height * size.height,
  };
}

export function rectToRelative(rect: CropRect, size: Size): RelativeRect {
  return {
    x: size.width > 0 ? rect.x / size.width : 0,
    y: size.height > 0 ? rect.y / size.height : 0,
    width: size.width > 0 ? rect.width / size.width : 1,
    height: size.height > 0 ? rect.height / size.height : 1,
  };
}

/** Пропорции прямоугольника: ширина / высота */
export function rectAspect(rect: CropRect): number {
  return rect.height > 0 ? rect.width / rect.height : 1;
}

/** Крупнейший кадр заданных пропорций внутри рамки — вокруг заданного центра. */
export function fitCropAspect(
  bounds: Size,
  aspect: number,
  centre: Point = { x: bounds.width / 2, y: bounds.height / 2 }
): CropRect {
  let width = bounds.width;
  let height = aspect > 0 ? width / aspect : bounds.height;
  if (height > bounds.height) {
    height = bounds.height;
    width = height * aspect;
  }
  return clampCrop({ x: centre.x - width / 2, y: centre.y - height / 2, width, height }, bounds);
}

/** Кадр целиком внутри рамки и не меньше минимума. */
export function clampCrop(rect: CropRect, bounds: Size): CropRect {
  const width = Math.min(bounds.width, Math.max(Math.min(MIN_CROP_PX, bounds.width), rect.width));
  const height = Math.min(
    bounds.height,
    Math.max(Math.min(MIN_CROP_PX, bounds.height), rect.height)
  );
  return {
    x: Math.min(bounds.width - width, Math.max(0, rect.x)),
    y: Math.min(bounds.height - height, Math.max(0, rect.y)),
    width,
    height,
  };
}

export function moveCrop(rect: CropRect, dx: number, dy: number, bounds: Size): CropRect {
  return clampCrop({ ...rect, x: rect.x + dx, y: rect.y + dy }, bounds);
}

function isCorner(handle: ResizeHandle): boolean {
  return handle.length === 2;
}

/**
 * Растягивание кадра за ручку на dx/dy: противоположная сторона (или угол) стоит на месте.
 * При заданных пропорциях сторона по ручке ведёт за собой вторую:
 * за угол кадр масштабируется, за сторону — меняется по направлению ручки и остаётся на своей оси по центру.
 */
export function resizeCrop(
  start: CropRect,
  handle: ResizeHandle,
  dx: number,
  dy: number,
  bounds: Size,
  aspect: number | null
): CropRect {
  const west = handle.includes('w');
  const north = handle.includes('n');
  let left = start.x;
  let top = start.y;
  let right = left + start.width;
  let bottom = top + start.height;
  if (west) left += dx;
  if (handle.includes('e')) right += dx;
  if (north) top += dy;
  if (handle.includes('s')) bottom += dy;

  if (!aspect) {
    // за рамку кадр не выходит: сторона останавливается на её краю
    left = Math.min(bounds.width, Math.max(0, left));
    right = Math.min(bounds.width, Math.max(0, right));
    top = Math.min(bounds.height, Math.max(0, top));
    bottom = Math.min(bounds.height, Math.max(0, bottom));
  }

  if (aspect) {
    let width = right - left;
    let height = bottom - top;
    if (isCorner(handle)) {
      // масштаб — по стороне, которая изменилась сильнее
      const factor = Math.max(Math.abs(width / start.width), Math.abs(height / start.height));
      width = start.width * factor;
      height = start.height * factor;
    } else if (west || handle.includes('e')) {
      height = width / aspect;
    } else {
      width = height * aspect;
    }
    // не выпускаем за рамку: уменьшаем вокруг неподвижной стороны или угла
    const anchorX = west ? right : left;
    const anchorY = north ? bottom : top;
    const axisX = start.x + start.width / 2;
    const axisY = start.y + start.height / 2;
    const roomX = isCorner(handle)
      ? west
        ? anchorX
        : bounds.width - anchorX
      : Math.min(axisX, bounds.width - axisX) * 2;
    const roomY = isCorner(handle)
      ? north
        ? anchorY
        : bounds.height - anchorY
      : Math.min(axisY, bounds.height - axisY) * 2;
    const fit = Math.min(1, roomX / width, roomY / height);
    if (fit < 1) {
      width = Math.max(Math.min(MIN_CROP_PX, bounds.width), width * fit);
      height = Math.max(Math.min(MIN_CROP_PX, bounds.height), height * fit);
    }
    left = isCorner(handle) ? (west ? anchorX - width : anchorX) : axisX - width / 2;
    top = isCorner(handle) ? (north ? anchorY - height : anchorY) : axisY - height / 2;
    right = left + width;
    bottom = top + height;
  }

  if (right - left < MIN_CROP_PX) {
    if (west) left = right - MIN_CROP_PX;
    else right = left + MIN_CROP_PX;
  }
  if (bottom - top < MIN_CROP_PX) {
    if (north) top = bottom - MIN_CROP_PX;
    else bottom = top + MIN_CROP_PX;
  }
  return clampCrop({ x: left, y: top, width: right - left, height: bottom - top }, bounds);
}

/** Пропорции формата кадра; null — свободный (стороны меняются независимо). */
export function cropAspectFor(
  format: CropFormatId,
  context: { original: number; template: number | null }
): number | null {
  if (format === 'free') return null;
  if (format === 'original') return context.original;
  // рамка не выбрана — формат шаблона ведёт себя как свободный
  if (format === 'template') return context.template;
  return cropFormat(format).aspect;
}
