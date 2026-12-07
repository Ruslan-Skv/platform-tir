import { clamp } from '@/features/photo-template/lib/color-utils';

import { DEFAULT_PHOTO_EDIT, cropFormat, nextRotation } from '../model/photo-edit.defaults';
import type { CropFormatId, PhotoEdit, RelativeRect } from '../model/photo-edit.types';
import {
  type CropRect,
  type Size,
  cropAspectFor,
  fitCropAspect,
  orientedSize,
  photoGeometry,
  rectAspect,
  rectFromRelative,
  rectToRelative,
  straightenLimit,
} from './geometry';

const EPSILON = 1e-6;

function sameRect(a: RelativeRect, b: RelativeRect): boolean {
  return (
    Math.abs(a.x - b.x) < EPSILON &&
    Math.abs(a.y - b.y) < EPSILON &&
    Math.abs(a.width - b.width) < EPSILON &&
    Math.abs(a.height - b.height) < EPSILON
  );
}

function samePixels(a: CropRect, b: CropRect): boolean {
  return (
    Math.abs(a.x - b.x) < 0.01 &&
    Math.abs(a.y - b.y) < 0.01 &&
    Math.abs(a.width - b.width) < 0.01 &&
    Math.abs(a.height - b.height) < 0.01
  );
}

function samePoints(
  a: readonly { x: number; y: number }[],
  b: readonly { x: number; y: number }[]
): boolean {
  return (
    a.length === b.length &&
    a.every(
      (point, index) =>
        Math.abs(point.x - b[index].x) < EPSILON && Math.abs(point.y - b[index].y) < EPSILON
    )
  );
}

function sameBlurs(a: PhotoEdit['blurs'][number], b: PhotoEdit['blurs'][number]): boolean {
  return a.id === b.id && Math.abs(a.size - b.size) < EPSILON && samePoints(a.points, b.points);
}

function sameOverlays(a: PhotoEdit['overlays'][number], b: PhotoEdit['overlays'][number]): boolean {
  return a.id === b.id && JSON.stringify(a) === JSON.stringify(b);
}

/** Одинаковые правки — для истории: повторное состояние не записывается */
export function photoEditEquals(a: PhotoEdit, b: PhotoEdit): boolean {
  return (
    a.rotation === b.rotation &&
    a.flipX === b.flipX &&
    a.flipY === b.flipY &&
    a.straighten === b.straighten &&
    a.sharpen === b.sharpen &&
    a.vignette === b.vignette &&
    ((a.crop === null && b.crop === null) ||
      (a.crop !== null && b.crop !== null && sameRect(a.crop, b.crop))) &&
    JSON.stringify(a.tone) === JSON.stringify(b.tone) &&
    a.overlays.length === b.overlays.length &&
    a.overlays.every((overlay, index) => sameOverlays(overlay, b.overlays[index])) &&
    a.blurs.length === b.blurs.length &&
    a.blurs.every((blur, index) => sameBlurs(blur, b.blurs[index]))
  );
}

/** Снимок отличается от исходного — метка в ленте и вопрос при уходе со страницы */
export function isPhotoEdited(edit: PhotoEdit): boolean {
  return !photoEditEquals(edit, DEFAULT_PHOTO_EDIT);
}

/**
 * Менялся ли сам кадр снимка (поворот, отражение, выравнивание, обрезка).
 * После этого прежнее положение снимка в рамке шаблона ни о чём не говорит — его начинают заново.
 */
export function isGeometryEdited(edit: PhotoEdit): boolean {
  return (
    edit.rotation !== 0 || edit.flipX || edit.flipY || edit.straighten !== 0 || edit.crop !== null
  );
}

/** Поворот на прямой угол: кадр и мазки размытия переходят на то же место снимка. */
export function rotatePhotoEdit(edit: PhotoEdit, source: Size, direction: 1 | -1): PhotoEdit {
  const rotation = nextRotation(edit.rotation, direction);
  const before = orientedSize(source, edit.rotation);
  // по часовой стрелке: доля (x, y) → (1 − y, x); против — (y, 1 − x)
  const turn = (point: { x: number; y: number }) =>
    direction === 1 ? { x: 1 - point.y, y: point.x } : { x: point.y, y: 1 - point.x };
  const turnRect = (rect: RelativeRect): RelativeRect =>
    direction === 1
      ? { x: 1 - rect.y - rect.height, y: rect.x, width: rect.height, height: rect.width }
      : { x: rect.y, y: 1 - rect.x - rect.width, width: rect.height, height: rect.width };
  return {
    ...edit,
    rotation,
    crop: edit.crop ? turnRect(edit.crop) : edit.crop,
    // кисть — доля ширины, а ширина с высотой меняются местами
    blurs: edit.blurs.map((stroke) => ({
      ...stroke,
      points: stroke.points.map(turn),
      size: stroke.size * (before.width / before.height),
    })),
  };
}

/** Отражение: кадр и мазки переходят на то же место, а наклон горизонта меняет знак. */
export function flipPhotoEdit(edit: PhotoEdit, axis: 'x' | 'y'): PhotoEdit {
  const horizontal = axis === 'x';
  const mirror = (point: { x: number; y: number }) =>
    horizontal ? { x: 1 - point.x, y: point.y } : { x: point.x, y: 1 - point.y };
  return {
    ...edit,
    flipX: horizontal ? !edit.flipX : edit.flipX,
    flipY: horizontal ? edit.flipY : !edit.flipY,
    straighten: -edit.straighten,
    crop: edit.crop
      ? horizontal
        ? { ...edit.crop, x: 1 - edit.crop.x - edit.crop.width }
        : { ...edit.crop, y: 1 - edit.crop.y - edit.crop.height }
      : edit.crop,
    blurs: edit.blurs.map((stroke) => ({ ...stroke, points: stroke.points.map(mirror) })),
  };
}

/**
 * Выравнивание горизонта. Автокадр пересчитывается сам; кадр, заданный вручную,
 * сохраняет пропорции и вписывается в новый автокадр — иначе в нём появятся пустые углы.
 */
export function straightenPhotoEdit(edit: PhotoEdit, source: Size, degrees: number): PhotoEdit {
  const oriented = orientedSize(source, edit.rotation);
  const limit = straightenLimit(oriented.width / oriented.height);
  // шаг 0.1°: тоньше на глаз не отличается
  const straighten = Math.round(clamp(degrees, -limit, limit) * 10) / 10;
  if (straighten === edit.straighten) return edit;

  const previous = photoGeometry(source, edit);
  const next = photoGeometry(source, { ...edit, straighten, crop: null });
  let crop: RelativeRect | null = null;
  if (edit.crop) {
    const bounds = rectFromRelative(next.inner, next.straightened);
    const current = rectFromRelative(edit.crop, previous.straightened);
    const centre = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
    const fitted = fitCropAspect(bounds, rectAspect(current), centre);
    crop = samePixels(fitted, bounds) ? null : rectToRelative(fitted, next.straightened);
  }
  return { ...edit, straighten, crop };
}

/**
 * Кадр под формат: крупнейший кадр этих пропорций внутри автокадра,
 * вокруг центра текущего кадра. «Свободный» оставляет кадр как есть.
 */
export function cropFormatPhotoEdit(
  edit: PhotoEdit,
  source: Size,
  format: CropFormatId,
  templateAspect: number | null
): PhotoEdit {
  if (format === 'free') return edit;
  const geometry = photoGeometry(source, edit);
  const bounds = rectFromRelative(geometry.inner, geometry.straightened);
  const aspect = cropAspectFor(format, {
    original: rectAspect(bounds),
    template: templateAspect,
  });
  // рамка не выбрана: формат шаблона ведёт себя как свободный
  if (!aspect) return edit;
  const current = rectFromRelative(geometry.crop, geometry.straightened);
  const centre = { x: current.x + current.width / 2, y: current.y + current.height / 2 };
  const fitted = fitCropAspect(bounds, aspect, centre);
  // кадр, совпадающий с автокадром, — это отсутствие кадрирования
  return {
    ...edit,
    crop: samePixels(fitted, bounds) ? null : rectToRelative(fitted, geometry.straightened),
  };
}

/** Какой формат у кадра сейчас — чтобы показать его в списке */
export function currentCropFormat(
  edit: PhotoEdit,
  source: Size,
  templateAspect: number | null
): CropFormatId {
  if (!edit.crop) return 'original';
  const geometry = photoGeometry(source, edit);
  const aspect = rectAspect(rectFromRelative(geometry.crop, geometry.straightened));
  if (templateAspect && Math.abs(aspect / templateAspect - 1) < 0.005) return 'template';
  const matched = ['square', '4:3', '3:2', '16:9', '9:16'].find((id) => {
    const format = cropFormat(id as CropFormatId);
    return format.aspect && Math.abs(aspect / format.aspect - 1) < 0.005;
  });
  return matched ? (matched as CropFormatId) : 'free';
}
