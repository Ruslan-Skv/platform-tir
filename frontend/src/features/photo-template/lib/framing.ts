import type { PhotoFit, PhotoFraming } from '@/shared/api/photo';

import { clamp01 } from './color-utils';
import type { TemplateRect } from './photo-template.types';

/** Кадр по умолчанию: снимок целиком «заполняет» окно и стоит по центру. */
export function defaultFraming(
  width: number,
  height: number,
  fit: PhotoFit = 'cover'
): PhotoFraming {
  return {
    fit,
    zoom: 1,
    offsetX: 0.5,
    offsetY: 0.5,
    width: Math.round(width),
    height: Math.round(height),
  };
}

/** Приводит сохранённые параметры кадра к рабочему виду; null — это не объект. */
export function normalizeFraming(
  raw: unknown,
  size: { width: number; height: number }
): PhotoFraming | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const num = (value: unknown, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return {
    fit: record.fit === 'contain' ? 'contain' : 'cover',
    zoom: Math.max(1, num(record.zoom, 1)),
    offsetX: clamp01(num(record.offsetX, 0.5)),
    offsetY: clamp01(num(record.offsetY, 0.5)),
    width: Math.max(1, Math.round(num(record.width, size.width))),
    height: Math.max(1, Math.round(num(record.height, size.height))),
  };
}

/** Где и каким размером лежит снимок в координатах макета. */
export interface PhotoPlacement {
  dx: number;
  dy: number;
  width: number;
  height: number;
}

/**
 * Геометрия кадра. Базовый масштаб: «заполнить» — снимок перекрывает всю область,
 * «вписать» — целиком помещается. zoom ≥ 1 увеличивает от базового.
 * Смещение 0..1: 0 — прижат к левому/верхнему краю области, 1 — к правому/нижнему, 0.5 — по центру.
 */
export function computePhotoPlacement(
  area: TemplateRect,
  photoWidth: number,
  photoHeight: number,
  framing: PhotoFraming
): PhotoPlacement {
  const sourceWidth = photoWidth > 0 ? photoWidth : 1;
  const sourceHeight = photoHeight > 0 ? photoHeight : 1;
  const base =
    framing.fit === 'cover'
      ? Math.max(area.width / sourceWidth, area.height / sourceHeight)
      : Math.min(area.width / sourceWidth, area.height / sourceHeight);
  const scale = base * Math.max(1, framing.zoom);
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;
  return {
    dx: area.x + (area.width - width) * framing.offsetX,
    dy: area.y + (area.height - height) * framing.offsetY,
    width,
    height,
  };
}

/** Сдвиг кадра мышью: dx/dy — на сколько пикселей макета сместили снимок. */
export function moveFraming(
  framing: PhotoFraming,
  area: TemplateRect,
  photoWidth: number,
  photoHeight: number,
  dx: number,
  dy: number
): PhotoFraming {
  const placement = computePhotoPlacement(area, photoWidth, photoHeight, framing);
  const freeX = area.width - placement.width;
  const freeY = area.height - placement.height;
  return {
    ...framing,
    offsetX: freeX === 0 ? 0.5 : clamp01(framing.offsetX + dx / freeX),
    offsetY: freeY === 0 ? 0.5 : clamp01(framing.offsetY + dy / freeY),
  };
}

/** Масштаб вокруг центра окна: точка снимка под центром остаётся на месте. */
export function zoomFraming(
  framing: PhotoFraming,
  area: TemplateRect,
  photoWidth: number,
  photoHeight: number,
  zoom: number
): PhotoFraming {
  const nextZoom = Math.max(1, zoom);
  if (nextZoom === framing.zoom) return framing;

  const before = computePhotoPlacement(area, photoWidth, photoHeight, framing);
  // центр окна в долях снимка
  const focusX = (area.x + area.width / 2 - before.dx) / before.width;
  const focusY = (area.y + area.height / 2 - before.dy) / before.height;

  const next: PhotoFraming = { ...framing, zoom: nextZoom };
  const after = computePhotoPlacement(area, photoWidth, photoHeight, next);
  const freeX = area.width - after.width;
  const freeY = area.height - after.height;
  next.offsetX = freeX === 0 ? 0.5 : clamp01((area.width / 2 - focusX * after.width) / freeX);
  next.offsetY = freeY === 0 ? 0.5 : clamp01((area.height / 2 - focusY * after.height) / freeY);
  return next;
}
