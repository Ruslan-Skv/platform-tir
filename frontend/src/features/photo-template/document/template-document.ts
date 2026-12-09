import type { PhotoFit } from '@/shared/api/photo';

import { clamp, clamp01, normalizeHexColor } from '../lib/color-utils';
import { DEFAULT_TEXT_FONT, createTemplateId } from '../lib/photo-template-config';
import type { ColorReplacementRule, TemplateRect } from '../lib/photo-template.types';
import type {
  BlendMode,
  CanvasBackground,
  Fill,
  LayerBackdrop,
  LayerShadow,
  LayerStroke,
  LayerType,
  PhotoLayer,
  ShapeKind,
  TemplateDocument,
  TemplateLayer,
} from './types';

/** Меньше — неразличимо на плитке, больше — браузер не соберёт кадр без падения памяти. */
export const CANVAS_MIN_SIZE = 256;
export const CANVAS_MAX_SIZE = 6096;

export interface CanvasPreset {
  id: string;
  label: string;
  hint: string;
  width: number;
  height: number;
}

export const CANVAS_PRESETS: readonly CanvasPreset[] = [
  {
    id: '3x4',
    label: '3:4',
    hint: 'Фото с телефона, 3024×4032',
    width: 3024,
    height: 4032,
  },
  { id: '4x3', label: '4:3', hint: 'Горизонтальный, 4032×3024', width: 4032, height: 3024 },
  { id: '1x1', label: '1:1', hint: 'Квадрат, 3024×3024', width: 3024, height: 3024 },
  { id: '9x16', label: '9:16', hint: 'История, 2160×3840', width: 2160, height: 3840 },
  { id: 'a4', label: 'A4', hint: 'Печать, вертикальный, 2480×3508', width: 2480, height: 3508 },
];

const BLEND_MODES: readonly BlendMode[] = [
  'normal',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
  'color-dodge',
  'soft-light',
];

export const LAYER_TYPE_LABELS: Record<LayerType, string> = {
  photo: 'Фото',
  text: 'Текст',
  picture: 'Картинка',
  icon: 'Иконка',
  shape: 'Фигура',
};

export const SHAPE_LABELS: Record<ShapeKind, string> = {
  rect: 'Прямоугольник',
  ellipse: 'Круг',
  line: 'Линия',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function toStringValue(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

export type CanvasSize = { width: number; height: number };

function centeredRect(
  size: CanvasSize,
  widthFraction: number,
  heightFraction: number
): TemplateRect {
  const width = Math.round(size.width * widthFraction);
  const height = Math.max(1, Math.round(size.height * heightFraction));
  return {
    x: Math.round((size.width - width) / 2),
    y: Math.round((size.height - height) / 2),
    width,
    height,
  };
}

/** Пустой шаблон: белый холст и место под фото на весь кадр. */
export function createEmptyDocument(size: CanvasSize): TemplateDocument {
  return {
    version: 2,
    canvas: {
      width: size.width,
      height: size.height,
      background: { type: 'color', color: '#ffffff' },
    },
    layers: [createLayer('photo', size)],
  };
}

function defaultFontSize(size: CanvasSize): number {
  return Math.max(8, Math.round(size.height * 0.022));
}

/** Новый слой посередине холста со значениями по умолчанию. */
export function createLayer(type: LayerType, size: CanvasSize): TemplateLayer {
  const base = {
    id: createTemplateId(type),
    name: LAYER_TYPE_LABELS[type],
    visible: true,
    locked: false,
    rotation: 0,
    opacity: 1,
    cornerRadius: 0,
    stroke: null,
    shadow: null,
    blend: 'normal' as BlendMode,
  };

  switch (type) {
    case 'photo':
      return {
        ...base,
        type,
        x: 0,
        y: 0,
        width: size.width,
        height: size.height,
        fit: 'cover',
      };
    case 'text':
      return {
        ...base,
        type,
        ...centeredRect(size, 0.6, 0.08),
        text: 'Текст',
        fontFamily: DEFAULT_TEXT_FONT,
        fontSize: defaultFontSize(size),
        fontWeight: 400,
        italic: false,
        underline: false,
        letterSpacing: 0,
        lineHeight: 1.2,
        multiline: true,
        autoFit: true,
        color: '#000000',
        align: 'left',
        vAlign: 'middle',
        backdrop: { type: 'none' as const },
      };
    case 'picture': {
      // квадрат по центру — пропорции подгоняются, когда картинка загрузится
      const side = Math.round(size.width * 0.4);
      return {
        ...base,
        type,
        x: Math.round((size.width - side) / 2),
        y: Math.round((size.height - side) / 2),
        width: side,
        height: side,
        src: '',
        fit: 'contain',
        colorReplacements: [],
        backdrop: { type: 'none' as const },
      };
    }
    case 'icon': {
      const side = Math.round(Math.min(size.width, size.height) * 0.15);
      return {
        ...base,
        type,
        x: Math.round((size.width - side) / 2),
        y: Math.round((size.height - side) / 2),
        width: side,
        height: side,
        iconId: '',
        color: '#111111',
        filled: false,
        strokeScale: 1,
        backdrop: { type: 'none' as const },
      };
    }
    case 'shape':
      return {
        ...base,
        type,
        ...centeredRect(size, 0.4, 0.1),
        shape: 'rect',
        fill: { type: 'color', color: '#111111' },
        backdrop: { type: 'none' as const },
      };
  }
}

/** Прямоугольник с тем же центром, вписанный в рамку с сохранением пропорций сторон. */
export function fitRectAspect(rect: TemplateRect, aspect: number): TemplateRect {
  if (!(aspect > 0)) return rect;
  let { width, height } = rect;
  if (width / height > aspect) width = height * aspect;
  else height = width / aspect;
  return {
    x: Math.round(rect.x + (rect.width - width) / 2),
    y: Math.round(rect.y + (rect.height - height) / 2),
    width: Math.max(1, Math.round(width)),
    height: Math.max(1, Math.round(height)),
  };
}

export function findPhotoLayer(document: TemplateDocument): PhotoLayer | undefined {
  return document.layers.find((layer): layer is PhotoLayer => layer.type === 'photo');
}

/** Копия слоя с новым id, смещённая на 20 px вправо-вниз. */
export function duplicateLayer(layer: TemplateLayer, size: CanvasSize): TemplateLayer {
  const offset = Math.max(8, Math.round(Math.min(size.width, size.height) * 0.02));
  const copy: TemplateLayer = {
    ...layer,
    id: createTemplateId(layer.type === 'photo' ? 'photo-copy' : layer.type),
    name: `${layer.name} (копия)`,
    x: layer.x + offset,
    y: layer.y + offset,
  };
  return copy;
}

export function moveLayer(
  layers: readonly TemplateLayer[],
  id: string,
  direction: -1 | 1
): TemplateLayer[] {
  const index = layers.findIndex((layer) => layer.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= layers.length) return [...layers];
  const next = [...layers];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** Переставляет слой на новое место в списке (снизу вверх). */
export function moveLayerTo(
  layers: readonly TemplateLayer[],
  id: string,
  toIndex: number
): TemplateLayer[] {
  const from = layers.findIndex((layer) => layer.id === id);
  if (from < 0) return [...layers];
  const next = [...layers];
  const [moved] = next.splice(from, 1);
  next.splice(clamp(toIndex, 0, next.length), 0, moved);
  return next;
}

function normalizeFill(raw: unknown, fallbackColor: string): Fill {
  if (!isRecord(raw)) return { type: 'color', color: fallbackColor };
  if (raw.type === 'none') return { type: 'none' };
  if (raw.type === 'gradient') {
    return {
      type: 'gradient',
      from: normalizeHexColor(raw.from, fallbackColor),
      to: normalizeHexColor(raw.to, '#000000'),
      angle: toNumber(raw.angle, 90),
    };
  }
  return { type: 'color', color: normalizeHexColor(raw.color, fallbackColor) };
}

function normalizeBackground(raw: unknown): CanvasBackground {
  if (isRecord(raw) && raw.type === 'image' && typeof raw.src === 'string' && raw.src !== '') {
    return { type: 'image', src: raw.src, fit: raw.fit === 'contain' ? 'contain' : 'cover' };
  }
  const fill = normalizeFill(raw, '#ffffff');
  return fill.type === 'none' ? { type: 'color', color: '#ffffff' } : fill;
}

function normalizeBackdrop(raw: unknown): LayerBackdrop {
  if (isRecord(raw) && raw.type === 'match') return { type: 'match' };
  if (isRecord(raw) && raw.type === 'color') {
    return { type: 'color', color: normalizeHexColor(raw.color, '#ffffff') };
  }
  return { type: 'none' };
}

function normalizeStroke(raw: unknown): LayerStroke | null {
  if (!isRecord(raw)) return null;
  const width = toNumber(raw.width, 0);
  if (width <= 0) return null;
  return { color: normalizeHexColor(raw.color, '#000000'), width: Math.min(4096, width) };
}

function normalizeShadow(raw: unknown): LayerShadow | null {
  if (!isRecord(raw)) return null;
  return {
    color: toStringValue(raw.color, 'rgba(0,0,0,0.35)'),
    blur: clamp(toNumber(raw.blur, 0), 0, 2048),
    offsetX: clamp(toNumber(raw.offsetX, 0), -2048, 2048),
    offsetY: clamp(toNumber(raw.offsetY, 0), -2048, 2048),
  };
}

function normalizeColorRules(raw: unknown): ColorReplacementRule[] {
  if (!Array.isArray(raw)) return [];
  const rules: ColorReplacementRule[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    rules.push({
      id: toStringValue(item.id, createTemplateId('color')),
      name: toStringValue(item.name, 'Цвет'),
      from: normalizeHexColor(item.from, '#ffffff'),
      to: normalizeHexColor(item.to, '#ffffff'),
      tolerance: clamp(toNumber(item.tolerance, 50), 0, 100),
      enabled: item.enabled !== false,
    });
  }
  return rules;
}

/** Зона не должна целиком уйти за пределы холста; частичный выход допустим. */
function normalizeLayerRect(
  raw: Record<string, unknown>,
  size: CanvasSize,
  fallback: TemplateRect
): TemplateRect | null {
  const x = toNumber(raw.x, fallback.x);
  const y = toNumber(raw.y, fallback.y);
  const width = toNumber(raw.width, fallback.width);
  const height = toNumber(raw.height, fallback.height);
  if (width <= 0 || height <= 0) return null;
  if (x >= size.width || y >= size.height || x + width <= 0 || y + height <= 0) return null;
  return {
    x: clamp(x, -size.width, size.width),
    y: clamp(y, -size.height, size.height),
    width: Math.min(width, size.width * 2),
    height: Math.min(height, size.height * 2),
  };
}

function normalizeLayer(raw: unknown, size: CanvasSize): TemplateLayer | null {
  if (!isRecord(raw)) return null;
  const type = raw.type;
  if (
    type !== 'photo' &&
    type !== 'text' &&
    type !== 'picture' &&
    type !== 'icon' &&
    type !== 'shape'
  ) {
    return null;
  }

  const fallback = createLayer(type, size);
  const rect = normalizeLayerRect(raw, size, fallback);
  if (!rect) return null;

  const base = {
    ...rect,
    id: toStringValue(raw.id, fallback.id),
    name: toStringValue(raw.name, fallback.name),
    visible: raw.visible !== false,
    locked: raw.locked === true,
    rotation: toNumber(raw.rotation, 0),
    opacity: clamp01(toNumber(raw.opacity, 1)),
    cornerRadius: clamp(toNumber(raw.cornerRadius, 0), 0, Math.min(rect.width, rect.height) / 2),
    stroke: normalizeStroke(raw.stroke),
    shadow: normalizeShadow(raw.shadow),
    blend: BLEND_MODES.includes(raw.blend as BlendMode) ? (raw.blend as BlendMode) : 'normal',
  };

  switch (type) {
    case 'photo':
      return { ...base, type, visible: true, locked: false, fit: fitOf(raw.fit) };
    case 'text':
      return {
        ...base,
        type,
        text: toStringValue(raw.text, ''),
        fontFamily: toStringValue(raw.fontFamily, DEFAULT_TEXT_FONT),
        fontSize: clamp(toNumber(raw.fontSize, defaultFontSize(size)), 1, size.height * 2),
        fontWeight: clamp(toNumber(raw.fontWeight, 400), 100, 900),
        italic: raw.italic === true,
        underline: raw.underline === true,
        letterSpacing: clamp(toNumber(raw.letterSpacing, 0), -size.width, size.width),
        lineHeight: clamp(toNumber(raw.lineHeight, 1.2), 0.5, 4),
        multiline: raw.multiline === true,
        autoFit: raw.autoFit !== false,
        color: normalizeHexColor(raw.color, '#000000'),
        align: raw.align === 'center' || raw.align === 'right' ? raw.align : 'left',
        vAlign: raw.vAlign === 'top' || raw.vAlign === 'bottom' ? raw.vAlign : 'middle',
        backdrop: normalizeBackdrop(raw.backdrop),
      };
    case 'picture': {
      const src = toStringValue(raw.src, '');
      if (src === '') return null;
      return {
        ...base,
        type,
        src,
        fit: raw.fit === 'cover' ? 'cover' : 'contain',
        colorReplacements: normalizeColorRules(raw.colorReplacements),
        backdrop: normalizeBackdrop(raw.backdrop),
      };
    }
    case 'icon':
      return {
        ...base,
        type,
        iconId: toStringValue(raw.iconId, ''),
        color: normalizeHexColor(raw.color, '#111111'),
        filled: raw.filled === true,
        strokeScale: clamp(toNumber(raw.strokeScale, 1), 0.25, 4),
        backdrop: normalizeBackdrop(raw.backdrop),
      };
    case 'shape':
      return {
        ...base,
        type,
        shape: raw.shape === 'ellipse' || raw.shape === 'line' ? (raw.shape as ShapeKind) : 'rect',
        fill: normalizeFill(raw.fill, '#111111'),
        backdrop: normalizeBackdrop(raw.backdrop),
      };
  }
}

function fitOf(value: unknown): PhotoFit {
  return value === 'contain' ? 'contain' : 'cover';
}

/**
 * Приводит сохранённый документ к рабочему виду: проставляет значения по умолчанию,
 * обрезает выходящие за пределы числа, выбрасывает битые слои.
 * Следит, чтобы место под фото было ровно одно. null — это не документ слоёв.
 */
export function normalizeTemplateDocument(raw: unknown): TemplateDocument | null {
  if (!isRecord(raw) || raw.version !== 2) return null;
  const rawCanvas = isRecord(raw.canvas) ? raw.canvas : {};
  const rawWidth = toNumber(rawCanvas.width, 0);
  const rawHeight = toNumber(rawCanvas.height, 0);
  if (rawWidth <= 0 || rawHeight <= 0) return null;
  const size = {
    width: clamp(rawWidth, 16, 8192),
    height: clamp(rawHeight, 16, 8192),
  };

  const layers: TemplateLayer[] = [];
  let hasPhoto = false;
  if (Array.isArray(raw.layers)) {
    for (const item of raw.layers) {
      const layer = normalizeLayer(item, size);
      if (!layer) continue;
      if (layer.type === 'photo') {
        if (hasPhoto) continue;
        hasPhoto = true;
      }
      layers.push(layer);
    }
  }
  if (!hasPhoto) layers.unshift(createLayer('photo', size));

  return {
    version: 2,
    canvas: { ...size, background: normalizeBackground(rawCanvas.background) },
    layers,
  };
}

/**
 * Слой из другого документа — из буфера обмена редактора: в рабочем виде и внутри холста.
 * null — это не слой или место под фото: оно в шаблоне одно и не переносится.
 */
export function normalizePastedLayer(raw: unknown, size: CanvasSize): TemplateLayer | null {
  if (!isRecord(raw) || raw.type === 'photo') return null;
  return normalizeLayer(centerIfAsideCanvas(raw, size), size);
}

/** Вставленный слой должен быть виден: целиком за холстом — переносим в центр. */
function centerIfAsideCanvas(
  raw: Record<string, unknown>,
  size: CanvasSize
): Record<string, unknown> {
  const width = toNumber(raw.width, 0);
  const height = toNumber(raw.height, 0);
  const x = toNumber(raw.x, 0);
  const y = toNumber(raw.y, 0);
  const aside =
    width > 0 &&
    height > 0 &&
    (x >= size.width || y >= size.height || x + width <= 0 || y + height <= 0);
  if (!aside) return raw;
  return {
    ...raw,
    x: Math.round((size.width - width) / 2),
    y: Math.round((size.height - height) / 2),
  };
}

/** Меняет размер холста, масштабируя слои пропорционально и сохраняя их по центру. */
export function scaleDocumentToCanvas(
  document: TemplateDocument,
  width: number,
  height: number
): TemplateDocument {
  const from = { width: document.canvas.width, height: document.canvas.height };
  const to = {
    width: clamp(Math.round(width), CANVAS_MIN_SIZE, CANVAS_MAX_SIZE),
    height: clamp(Math.round(height), CANVAS_MIN_SIZE, CANVAS_MAX_SIZE),
  };
  const scale = Math.min(to.width / from.width, to.height / from.height);
  const dx = (to.width - from.width * scale) / 2;
  const dy = (to.height - from.height * scale) / 2;
  const scaled = (value: number) => value * scale;
  const scaleRect = (rect: TemplateRect): TemplateRect => ({
    x: scaled(rect.x) + dx,
    y: scaled(rect.y) + dy,
    width: scaled(rect.width),
    height: scaled(rect.height),
  });
  const scaleStroke = (stroke: LayerStroke | null): LayerStroke | null =>
    stroke ? { ...stroke, width: scaled(stroke.width) } : null;
  const scaleShadow = (shadow: LayerShadow | null): LayerShadow | null =>
    shadow
      ? {
          ...shadow,
          blur: scaled(shadow.blur),
          offsetX: scaled(shadow.offsetX),
          offsetY: scaled(shadow.offsetY),
        }
      : null;

  return {
    ...document,
    canvas: { ...to, background: document.canvas.background },
    layers: document.layers.map((layer) => {
      const common = {
        ...scaleRect(layer),
        cornerRadius: scaled(layer.cornerRadius),
        stroke: scaleStroke(layer.stroke),
        shadow: scaleShadow(layer.shadow),
      };
      if (layer.type === 'text') {
        return {
          ...layer,
          ...common,
          fontSize: scaled(layer.fontSize),
          letterSpacing: scaled(layer.letterSpacing),
        };
      }
      return { ...layer, ...common };
    }),
  };
}
