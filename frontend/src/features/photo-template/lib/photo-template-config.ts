import type { PhotoFraming } from '@/shared/api/photo';

import { clamp, normalizeHexColor } from './color-utils';
import type {
  ColorReplacementRule,
  ImageZone,
  PhotoTemplateConfig,
  PhotoWindowSettings,
  TemplateFont,
  TemplateRect,
  TemplateZone,
  TextZone,
} from './photo-template.types';

/** Шрифты, подключённые на сайте (globals.css): доступны текстовым зонам без загрузки файлов. */
export const SITE_TEXT_FONTS: readonly string[] = ['Play', 'Oswald'];
export const DEFAULT_TEXT_FONT = 'Play';
export const DEFAULT_BACKGROUND_COLOR = '#ffffff';
export const TEXT_FONT_WEIGHTS: readonly number[] = [300, 400, 500, 600, 700];

export function createTemplateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function toStringValue(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

export function createDefaultPhotoWindow(image: {
  width: number;
  height: number;
}): PhotoWindowSettings {
  return {
    x: Math.round(image.width * 0.1),
    y: Math.round(image.height * 0.1),
    width: Math.round(image.width * 0.8),
    height: Math.round(image.height * 0.8),
    fit: 'cover',
  };
}

function normalizePhotoWindow(
  raw: unknown,
  image: { width: number; height: number }
): PhotoWindowSettings {
  const fallback = createDefaultPhotoWindow(image);
  const x = clamp(toNumber(isRecord(raw) ? raw.x : fallback.x, fallback.x), 0, image.width - 1);
  const y = clamp(toNumber(isRecord(raw) ? raw.y : fallback.y, fallback.y), 0, image.height - 1);
  const width = clamp(
    toNumber(isRecord(raw) ? raw.width : fallback.width, fallback.width),
    1,
    image.width - x
  );
  const height = clamp(
    toNumber(isRecord(raw) ? raw.height : fallback.height, fallback.height),
    1,
    image.height - y
  );
  return {
    x,
    y,
    width,
    height,
    fit: isRecord(raw) && raw.fit === 'contain' ? 'contain' : 'cover',
  };
}

function normalizeRect(
  raw: Record<string, unknown>,
  image: { width: number; height: number },
  fallback: TemplateRect
): TemplateRect | null {
  const x = toNumber(raw.x, fallback.x);
  const y = toNumber(raw.y, fallback.y);
  const width = toNumber(raw.width, fallback.width);
  const height = toNumber(raw.height, fallback.height);
  if (width <= 0 || height <= 0) return null;
  // зона не должна целиком уйти за пределы макета
  if (x >= image.width || y >= image.height || x + width <= 0 || y + height <= 0) return null;
  return {
    x: clamp(x, -image.width, image.width),
    y: clamp(y, -image.height, image.height),
    width: Math.min(width, image.width * 2),
    height: Math.min(height, image.height * 2),
  };
}

function normalizeTextZone(
  raw: Record<string, unknown>,
  image: { width: number; height: number }
): TextZone | null {
  const fallback = createTextZone(image);
  const rect = normalizeRect(raw, image, fallback);
  if (!rect) return null;
  const align = raw.align === 'center' || raw.align === 'right' ? raw.align : 'left';
  const vAlign = raw.vAlign === 'top' || raw.vAlign === 'bottom' ? raw.vAlign : 'middle';
  return {
    ...rect,
    type: 'text',
    id: toStringValue(raw.id, fallback.id),
    name: toStringValue(raw.name, fallback.name),
    enabled: raw.enabled === true,
    cover:
      typeof raw.cover === 'string' && raw.cover
        ? normalizeHexColor(raw.cover, DEFAULT_BACKGROUND_COLOR)
        : null,
    text: toStringValue(raw.text, ''),
    fontFamily: toStringValue(raw.fontFamily, DEFAULT_TEXT_FONT),
    fontSize: clamp(toNumber(raw.fontSize, fallback.fontSize), 1, image.height * 2),
    fontWeight: clamp(toNumber(raw.fontWeight, 400), 100, 900),
    italic: raw.italic === true,
    letterSpacing: clamp(toNumber(raw.letterSpacing, 0), -image.width, image.width),
    lineHeight: clamp(toNumber(raw.lineHeight, 1.2), 0.5, 4),
    multiline: raw.multiline === true,
    color: normalizeHexColor(raw.color, '#000000'),
    align,
    vAlign,
  };
}

function normalizeImageZone(
  raw: Record<string, unknown>,
  image: { width: number; height: number }
): ImageZone | null {
  const fallback = createImageZone(image);
  const rect = normalizeRect(raw, image, fallback);
  if (!rect) return null;
  return {
    ...rect,
    type: 'image',
    id: toStringValue(raw.id, fallback.id),
    name: toStringValue(raw.name, fallback.name),
    enabled: raw.enabled === true,
    cover:
      typeof raw.cover === 'string' && raw.cover
        ? normalizeHexColor(raw.cover, DEFAULT_BACKGROUND_COLOR)
        : null,
    src: typeof raw.src === 'string' && raw.src ? raw.src : null,
    fit: raw.fit === 'cover' ? 'cover' : 'contain',
  };
}

/** Новый текст: зона по центру макета, шрифт сайта (фирменный подключается в разделе «Шаблоны фото»). */
export function createTextZone(
  bounds: { width: number; height: number },
  overrides: Partial<Omit<TextZone, 'type'>> = {}
): TextZone {
  return {
    id: createTemplateId('text'),
    type: 'text',
    name: 'Текст',
    enabled: true,
    x: Math.round(bounds.width * 0.3),
    y: Math.round(bounds.height * 0.3),
    width: Math.round(bounds.width * 0.4),
    height: Math.round(bounds.height * 0.08),
    cover: null,
    text: 'Текст',
    fontFamily: DEFAULT_TEXT_FONT,
    fontSize: Math.max(8, Math.round(bounds.height * 0.022)),
    fontWeight: 400,
    italic: false,
    letterSpacing: Math.round(bounds.height * 0.001),
    lineHeight: 1.2,
    multiline: false,
    color: '#000000',
    align: 'left',
    vAlign: 'middle',
    ...overrides,
  };
}

export function createImageZone(
  bounds: { width: number; height: number },
  overrides: Partial<Omit<ImageZone, 'type'>> = {}
): ImageZone {
  return {
    id: createTemplateId('image'),
    type: 'image',
    name: 'Картинка',
    enabled: true,
    x: Math.round(bounds.width * 0.3),
    y: Math.round(bounds.height * 0.4),
    width: Math.round(bounds.width * 0.4),
    height: Math.round(bounds.height * 0.2),
    cover: null,
    src: null,
    fit: 'contain',
    ...overrides,
  };
}

export function createColorRule(
  overrides: Partial<Omit<ColorReplacementRule, 'id'>> = {}
): ColorReplacementRule {
  return {
    id: createTemplateId('color'),
    name: 'Цвет',
    from: '#000000',
    to: '#000000',
    tolerance: 50,
    enabled: true,
    ...overrides,
  };
}

/** Шрифты, доступные текстовым зонам: загруженные в шаблон + подключённые на сайте. */
export function getTemplateFontFamilies(config: Pick<PhotoTemplateConfig, 'fonts'>): string[] {
  const uploaded = config.fonts.map((font) => font.family).filter((family) => family.trim() !== '');
  return [...new Set([...uploaded, ...SITE_TEXT_FONTS])];
}

/**
 * Приводит сохранённый конфиг к рабочему виду: проставляет значения по умолчанию,
 * обрезает выходящие за пределы числа, выбрасывает битые зоны и правила.
 * null — конфиг без макета не имеет смысла, вызывающий код берёт преднастройку.
 */
export function normalizePhotoTemplateConfig(raw: unknown): PhotoTemplateConfig | null {
  if (!isRecord(raw)) return null;

  const image = isRecord(raw.image) ? raw.image : {};
  const url = toStringValue(image.url, '');
  const width = toNumber(image.width, 0);
  const height = toNumber(image.height, 0);
  if (url === '' || width <= 0 || height <= 0) return null;
  const bounds = { width, height };

  const colorReplacements: ColorReplacementRule[] = [];
  if (Array.isArray(raw.colorReplacements)) {
    for (const item of raw.colorReplacements) {
      if (!isRecord(item)) continue;
      colorReplacements.push({
        id: toStringValue(item.id, createTemplateId('color')),
        name: toStringValue(item.name, 'Цвет'),
        from: normalizeHexColor(item.from, DEFAULT_BACKGROUND_COLOR),
        to: normalizeHexColor(item.to, DEFAULT_BACKGROUND_COLOR),
        tolerance: clamp(toNumber(item.tolerance, 50), 0, 100),
        enabled: item.enabled !== false,
      });
    }
  }

  const fonts: TemplateFont[] = [];
  if (Array.isArray(raw.fonts)) {
    for (const item of raw.fonts) {
      if (!isRecord(item)) continue;
      const fileUrl = toStringValue(item.url, '');
      const family = toStringValue(item.family, '').trim();
      if (fileUrl === '' || family === '') continue;
      fonts.push({
        id: toStringValue(item.id, createTemplateId('font')),
        family,
        weight: clamp(toNumber(item.weight, 400), 100, 900),
        style: item.style === 'italic' ? 'italic' : 'normal',
        url: fileUrl,
        fileName: toStringValue(item.fileName, ''),
      });
    }
  }

  const zones: TemplateZone[] = [];
  if (Array.isArray(raw.zones)) {
    for (const item of raw.zones) {
      if (!isRecord(item)) continue;
      if (item.type !== 'text' && item.type !== 'image') continue;
      const zone =
        item.type === 'image' ? normalizeImageZone(item, bounds) : normalizeTextZone(item, bounds);
      if (zone) zones.push(zone);
    }
  }

  return {
    version: 1,
    enabled: raw.enabled !== false,
    image: { url, width, height },
    backgroundColor: normalizeHexColor(raw.backgroundColor, DEFAULT_BACKGROUND_COLOR),
    colorReplacements,
    photoWindow: normalizePhotoWindow(raw.photoWindow, bounds),
    fonts,
    zones,
  };
}

/** Вырезает из параметров кадра то, что хранится на фото. */
export function pickStoredFraming(framing: PhotoFraming): PhotoFraming {
  return {
    fit: framing.fit,
    zoom: framing.zoom,
    offsetX: framing.offsetX,
    offsetY: framing.offsetY,
    width: framing.width,
    height: framing.height,
  };
}
