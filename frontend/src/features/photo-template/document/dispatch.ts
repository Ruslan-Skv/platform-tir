import type { PhotoFit } from '@/shared/api/photo';

import { normalizePhotoTemplateConfig } from '../lib/photo-template-config';
import type { PhotoTemplateConfig, TemplateFont, TemplateRect } from '../lib/photo-template.types';
import { convertLegacyConfig } from './legacy-convert';
import { normalizeTemplateDocument } from './template-document';
import type { TemplateDocument } from './types';

/**
 * Документ шаблона в том виде, в каком он хранится и отрисовывается.
 * version 1 — прежний PNG-макет с зонами (его рисует lib/render.ts),
 * version 2 — холст со слоями (движок слоёв в engine/).
 */
export type AnyTemplateDocument = PhotoTemplateConfig | TemplateDocument;

export function isLayeredDocument(document: AnyTemplateDocument): document is TemplateDocument {
  return document.version === 2;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Приводит сохранённый JSON к рабочему виду; null — это не документ шаблона. */
export function normalizeAnyDocument(raw: unknown): AnyTemplateDocument | null {
  return isRecord(raw) && raw.version === 2
    ? normalizeTemplateDocument(raw)
    : normalizePhotoTemplateConfig(raw);
}

export type TemplateCanvasSize = { width: number; height: number };

/** Квадрат холста: x и y всегда нули — чтобы использовать там, где нужен прямоугольник. */
export function templateCanvasSize(document: AnyTemplateDocument): TemplateCanvasSize {
  const size = isLayeredDocument(document) ? document.canvas : document.image;
  return { width: size.width, height: size.height };
}

/** Область, в которую встаёт снимок: для прежнего макета — весь кадр, для слоёв — место под фото. */
export function templatePhotoArea(document: AnyTemplateDocument): TemplateRect {
  if (!isLayeredDocument(document)) {
    return { x: 0, y: 0, width: document.image.width, height: document.image.height };
  }
  const photo = document.layers.find((layer) => layer.type === 'photo');
  return photo
    ? { x: photo.x, y: photo.y, width: photo.width, height: photo.height }
    : { x: 0, y: 0, width: document.canvas.width, height: document.canvas.height };
}

/** Как снимок встаёт в рамку, пока его не подогнали вручную. */
export function templateDefaultFit(document: AnyTemplateDocument): PhotoFit {
  if (!isLayeredDocument(document)) return document.photoWindow.fit;
  const photo = document.layers.find((layer) => layer.type === 'photo');
  return photo?.fit ?? 'cover';
}

/** Документ, который открывается в редакторе: прежний формат переводится в слои. */
export function toEditableDocument(document: AnyTemplateDocument): TemplateDocument {
  return isLayeredDocument(document) ? document : convertLegacyConfig(document);
}

/** Шрифты, которые прежний макет принёс с собой: в библиотеке шрифтов их может не быть. */
export function templateOwnFonts(document: AnyTemplateDocument): TemplateFont[] {
  return isLayeredDocument(document) ? [] : document.fonts;
}
