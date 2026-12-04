import type { PhotoFraming } from '@/shared/api/photo';

import {
  applyColorReplacements,
  compileColorReplacements,
  isEffectiveColorRule,
} from './color-replacement';
import { parseHexColor } from './color-utils';
import { cssFontFamily } from './fonts';
import { computePhotoPlacement } from './framing';
import type {
  PhotoTemplateConfig,
  TemplateRect,
  TemplateZone,
  TextZone,
} from './photo-template.types';

export interface TemplateAssets {
  /** PNG-макет */
  image: HTMLImageElement;
  /** Картинки графических зон по id зоны; что не загрузилось — отсутствует */
  zoneImages: Map<string, HTMLImageElement>;
}

export interface TemplateRenderContext {
  config: PhotoTemplateConfig;
  assets: TemplateAssets;
  /** Готовые базовые слои по ключу «конфиг + размер»; пересобираются только при изменении шаблона */
  baseCache: Map<string, HTMLCanvasElement>;
}

/** Ниже этой доли размера шрифт зоны не уменьшаем, чтобы вместить текст, — лучше обрезать. */
const MIN_TEXT_SCALE = 0.35;

export function createRenderContext(
  config: PhotoTemplateConfig,
  assets: TemplateAssets
): TemplateRenderContext {
  return { config, assets, baseCache: new Map() };
}

export interface CanvasSize {
  width: number;
  height: number;
}

export function templateCanvasSize(config: PhotoTemplateConfig, scale: number): CanvasSize {
  return {
    width: Math.max(1, Math.round(config.image.width * scale)),
    height: Math.max(1, Math.round(config.image.height * scale)),
  };
}

/** Область снимка — весь кадр: снимок лежит под макетом, рамка накладывается сверху. */
export function photoArea(config: PhotoTemplateConfig): TemplateRect {
  return { x: 0, y: 0, width: config.image.width, height: config.image.height };
}

export interface RenderFrameOptions {
  photo?: HTMLImageElement | null;
  framing?: PhotoFraming | null;
  /** Нейтральная заглушка вместо снимка (редактор шаблона без тестового фото) */
  placeholder?: boolean;
  /** Готовый canvas подходящего размера — чтобы не создавать новый на каждое движение мыши */
  target?: HTMLCanvasElement;
}

/**
 * Собирает кадр: непрозрачная подложка → снимок на весь кадр → базовый слой шаблона.
 * У базового слоя своя прозрачность: через прозрачное окно снимок виден целиком,
 * через матовые участки рамки — приглушён.
 * scale 1 — разрешение макета (итоговый файл), меньше — превью.
 */
export function renderTemplateFrame(
  ctx: TemplateRenderContext,
  scale: number,
  options: RenderFrameOptions = {}
): HTMLCanvasElement {
  const size = templateCanvasSize(ctx.config, scale);
  const canvas = takeCanvas(options.target, size);
  const g = canvas.getContext('2d');
  if (!g) throw new Error('Canvas 2D недоступен в этом браузере');

  // подложка непрозрачная: у макета бывают полупрозрачные участки, а JPEG альфы не хранит
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.clearRect(0, 0, size.width, size.height);
  g.fillStyle = ctx.config.backgroundColor;
  g.fillRect(0, 0, size.width, size.height);

  const area = photoArea(ctx.config);
  if (options.photo && options.framing) {
    drawPhoto(g, options.photo, options.framing, area, scale);
  } else if (options.placeholder) {
    drawPlaceholder(g, area, scale);
  }

  g.drawImage(getTemplateBase(ctx, scale, size), 0, 0);
  return canvas;
}

function takeCanvas(target: HTMLCanvasElement | undefined, size: CanvasSize): HTMLCanvasElement {
  const canvas = target ?? document.createElement('canvas');
  if (canvas.width !== size.width) canvas.width = size.width;
  if (canvas.height !== size.height) canvas.height = size.height;
  return canvas;
}

function getTemplateBase(
  ctx: TemplateRenderContext,
  scale: number,
  size: CanvasSize
): HTMLCanvasElement {
  const key = templateBaseKey(ctx.config, size);
  const cached = ctx.baseCache.get(key);
  if (cached) {
    // ключ последний в очереди на удаление — самый свежий
    ctx.baseCache.delete(key);
    ctx.baseCache.set(key, cached);
    return cached;
  }
  const canvas = buildTemplateBase(ctx.config, ctx.assets, scale, size);
  // превью и полный размер чередуются — держим несколько готовых слоёв
  if (ctx.baseCache.size >= 4) {
    const oldest = ctx.baseCache.keys().next().value;
    if (oldest !== undefined) ctx.baseCache.delete(oldest);
  }
  ctx.baseCache.set(key, canvas);
  return canvas;
}

function templateBaseKey(config: PhotoTemplateConfig, size: CanvasSize): string {
  return JSON.stringify({
    size,
    image: config.image.url,
    background: config.backgroundColor,
    rules: config.colorReplacements.filter(isEffectiveColorRule),
    zones: config.zones.filter((zone) => zone.enabled),
  });
}

/** Материал пикселя: цвет и прозрачность, которыми закрашивается место под зоной. */
export interface ZoneCoverMaterial {
  r: number;
  g: number;
  b: number;
  a: number;
}

interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Материал, которого в прямоугольнике больше всего, — среднее по самой частой ячейке.
 * Ячейки шириной 16 уровней: шум экспорта (альфа 168–175 у шапки) не дробит один материал
 * на десятки «разных», а среднее внутри ячейки даёт представительное значение.
 */
export function pickZoneCoverMaterial(
  data: Uint8ClampedArray,
  size: CanvasSize,
  rect: PixelRect
): ZoneCoverMaterial {
  // ячейка → [пикселей, сумма r, сумма g, сумма b, сумма альфы]
  const bins = new Map<number, number[]>();
  for (let y = rect.y; y < rect.y + rect.height; y += 1) {
    for (let x = rect.x; x < rect.x + rect.width; x += 1) {
      const i = (y * size.width + x) * 4;
      const key =
        ((data[i] >> 4) << 12) |
        ((data[i + 1] >> 4) << 8) |
        ((data[i + 2] >> 4) << 4) |
        (data[i + 3] >> 4);
      const bin = bins.get(key);
      if (bin) {
        bin[0] += 1;
        bin[1] += data[i];
        bin[2] += data[i + 1];
        bin[3] += data[i + 2];
        bin[4] += data[i + 3];
      } else {
        bins.set(key, [1, data[i], data[i + 1], data[i + 2], data[i + 3]]);
      }
    }
  }
  let best: number[] | null = null;
  for (const bin of bins.values()) {
    if (!best || bin[0] > best[0]) best = bin;
  }
  if (!best) return { r: 0, g: 0, b: 0, a: 0 };
  return {
    r: Math.round(best[1] / best[0]),
    g: Math.round(best[2] / best[0]),
    b: Math.round(best[3] / best[0]),
    a: Math.round(best[4] / best[0]),
  };
}

/** Пересекает прямоугольник зоны с холстом; наружное округление — чтобы по краю не осталась кайма. */
function zonePixelRect(zone: TemplateZone, scale: number, size: CanvasSize): PixelRect {
  const rect = outwardRect(zone, scale);
  const x = Math.max(0, rect.x);
  const y = Math.max(0, rect.y);
  return {
    x,
    y,
    width: Math.max(0, Math.min(size.width, rect.x + rect.width) - x),
    height: Math.max(0, Math.min(size.height, rect.y + rect.height) - y),
  };
}

/**
 * Закрашивает место под включёнными зонами прямо в пикселях макета — с заменой прозрачности,
 * а не поверх: старый текст не должен просвечивать через матовую подложку.
 * Материал берём с нетронутого макета, чтобы соседние зоны не влияли друг на друга.
 */
function applyZoneCovers(
  data: Uint8ClampedArray,
  size: CanvasSize,
  config: PhotoTemplateConfig,
  scale: number
): void {
  const active = config.zones.filter((zone) => zone.enabled);
  if (active.length === 0) return;

  const covers = active.map((zone) => {
    const rect = zonePixelRect(zone, scale, size);
    const own = zone.cover ? parseHexColor(zone.cover) : null;
    return {
      rect,
      material: own
        ? { r: own[0], g: own[1], b: own[2], a: 255 }
        : pickZoneCoverMaterial(data, size, rect),
    };
  });
  for (const { rect, material } of covers) {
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

/**
 * Базовый слой: PNG-макет с закрашенными включёнными зонами, заменами цветов и новым содержимым зон.
 * Прозрачность макета сохраняется: через прозрачное окно и матовые участки виден снимок.
 */
function buildTemplateBase(
  config: PhotoTemplateConfig,
  assets: TemplateAssets,
  scale: number,
  size: CanvasSize
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('Canvas 2D недоступен в этом браузере');

  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(assets.image, 0, 0, size.width, size.height);

  const imageData = g.getImageData(0, 0, size.width, size.height);
  applyZoneCovers(imageData.data, size, config, scale);

  const replacements = compileColorReplacements(config.colorReplacements);
  if (replacements.length > 0) applyColorReplacements(imageData.data, replacements);
  g.putImageData(imageData, 0, 0);

  for (const zone of config.zones) {
    if (zone.enabled) drawZone(g, zone, assets, scale);
  }
  return canvas;
}

function drawPhoto(
  g: CanvasRenderingContext2D,
  photo: HTMLImageElement,
  framing: PhotoFraming,
  area: TemplateRect,
  scale: number
): void {
  const placement = computePhotoPlacement(area, photo.naturalWidth, photo.naturalHeight, framing);
  g.drawImage(
    photo,
    placement.dx * scale,
    placement.dy * scale,
    placement.width * scale,
    placement.height * scale
  );
}

function drawPlaceholder(g: CanvasRenderingContext2D, area: TemplateRect, scale: number): void {
  const box = scaleRect(area, scale);
  g.fillStyle = '#e5e7eb';
  g.fillRect(box.x, box.y, box.width, box.height);
  // крупная диагональная штриховка — читается и в маленьком превью, и на большом
  const step = Math.max(12, 28 * scale);
  g.strokeStyle = '#d1d5db';
  g.lineWidth = Math.max(1, 6 * scale);
  g.beginPath();
  for (let start = box.x - box.height; start < box.x + box.width; start += step * 2) {
    g.moveTo(start, box.y + box.height);
    g.lineTo(start + box.height, box.y);
  }
  g.stroke();
}

function drawZone(
  g: CanvasRenderingContext2D,
  zone: TemplateZone,
  assets: TemplateAssets,
  scale: number
): void {
  if (zone.type === 'image') {
    const image = zone.src ? assets.zoneImages.get(zone.id) : undefined;
    if (image) drawImageFit(g, image, scaleRect(zone, scale), zone.fit);
    return;
  }
  drawText(g, zone, scaleRect(zone, scale), scale);
}

interface TextLayout {
  font: string;
  size: number;
  /** Строки, каждая — массив символов */
  lines: string[][];
  lineWidths: number[];
  lineHeight: number;
}

function drawText(
  g: CanvasRenderingContext2D,
  zone: TextZone,
  box: TemplateRect,
  scale: number
): void {
  const rawLines = zone.multiline ? zone.text.split(/\r?\n/) : [zone.text.replace(/\r?\n/g, ' ')];
  if (rawLines.every((line) => line.trim() === '')) return;

  const baseSize = Math.max(1, zone.fontSize * scale);
  const spacing = zone.letterSpacing * scale;
  const makeFont = (size: number) =>
    `${zone.italic ? 'italic ' : ''}${zone.fontWeight} ${size}px ${cssFontFamily(zone.fontFamily)}, sans-serif`;

  // подбираем наибольший размер, при котором текст помещается в зону
  const minSize = baseSize * MIN_TEXT_SCALE;
  let layout = layoutText(g, zone, rawLines, makeFont, baseSize, spacing, box.width);
  while (
    (layout.lines.some((_, i) => layout.lineWidths[i] > box.width) ||
      layout.lines.length * layout.lineHeight > box.height) &&
    layout.size > minSize
  ) {
    const nextSize = Math.max(minSize, layout.size - Math.max(0.5, baseSize * 0.05));
    layout = layoutText(g, zone, rawLines, makeFont, nextSize, spacing, box.width);
  }

  const totalHeight = layout.lines.length * layout.lineHeight;
  const top =
    zone.vAlign === 'top'
      ? box.y
      : zone.vAlign === 'bottom'
        ? box.y + box.height - totalHeight
        : box.y + (box.height - totalHeight) / 2;

  g.save();
  g.beginPath();
  g.rect(box.x, box.y, box.width, box.height);
  g.clip();
  g.font = layout.font;
  g.fillStyle = zone.color;
  g.textBaseline = 'middle';
  g.textAlign = 'left';

  layout.lines.forEach((line, index) => {
    const lineWidth = layout.lineWidths[index];
    const left =
      zone.align === 'center'
        ? box.x + (box.width - lineWidth) / 2
        : zone.align === 'right'
          ? box.x + box.width - lineWidth
          : box.x;
    const y = top + layout.lineHeight * (index + 0.5);
    if (spacing === 0) {
      g.fillText(line.join(''), left, y);
      return;
    }
    let cursor = left;
    for (const char of line) {
      g.fillText(char, cursor, y);
      cursor += g.measureText(char).width + spacing;
    }
  });
  g.restore();
}

function layoutText(
  g: CanvasRenderingContext2D,
  zone: TextZone,
  rawLines: string[],
  makeFont: (size: number) => string,
  size: number,
  spacing: number,
  maxWidth: number
): TextLayout {
  g.save();
  g.font = makeFont(size);
  const lines = rawLines.flatMap((line) => wrapText(g, line, spacing, maxWidth, zone.multiline));
  const lineWidths = lines.map((line) => measureLineWidth(g, line, spacing));
  g.restore();
  return { font: makeFont(size), size, lines, lineWidths, lineHeight: size * zone.lineHeight };
}

/** Межбуквенный интервал считается по ширине «до последней буквы», без хвоста после неё. */
function measureLineWidth(g: CanvasRenderingContext2D, line: string[], spacing: number): number {
  if (line.length === 0) return 0;
  const charsWidth = line.reduce((sum, char) => sum + g.measureText(char).width, 0);
  return charsWidth + spacing * (line.length - 1);
}

function wrapText(
  g: CanvasRenderingContext2D,
  text: string,
  spacing: number,
  maxWidth: number,
  multiline: boolean
): string[][] {
  const measure = (chars: string[]) => measureLineWidth(g, chars, spacing);
  const whole = Array.from(text.trim());
  if (!multiline || measure(whole) <= maxWidth) return [whole];

  // режем по пробелам, длинное слово — посимвольно
  const lines: string[][] = [];
  let current: string[] = [];
  for (const word of text.trim().split(/\s+/)) {
    const chars = Array.from(word);
    const candidate = current.length > 0 ? [...current, ' ', ...chars] : chars;
    if (current.length > 0 && measure(candidate) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current.length > 0) {
      lines.push(current);
      current = [];
    }
    for (const char of chars) {
      if (current.length > 0 && measure([...current, char]) > maxWidth) {
        lines.push(current);
        current = [];
      }
      current.push(char);
    }
    current.push(' ');
  }
  if (current.length > 0) {
    while (current[current.length - 1] === ' ') current.pop();
    if (current.length > 0) lines.push(current);
  }
  return lines;
}

function drawImageFit(
  g: CanvasRenderingContext2D,
  image: HTMLImageElement,
  box: TemplateRect,
  fit: 'contain' | 'cover'
): void {
  const sourceWidth = image.naturalWidth || image.width;
  const sourceHeight = image.naturalHeight || image.height;
  if (!sourceWidth || !sourceHeight) return;
  const scale =
    fit === 'cover'
      ? Math.max(box.width / sourceWidth, box.height / sourceHeight)
      : Math.min(box.width / sourceWidth, box.height / sourceHeight);
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;
  g.save();
  g.beginPath();
  g.rect(box.x, box.y, box.width, box.height);
  g.clip();
  g.drawImage(
    image,
    box.x + (box.width - width) / 2,
    box.y + (box.height - height) / 2,
    width,
    height
  );
  g.restore();
}

function scaleRect(rect: TemplateRect, scale: number): TemplateRect {
  return {
    x: rect.x * scale,
    y: rect.y * scale,
    width: rect.width * scale,
    height: rect.height * scale,
  };
}

/** Прямоугольник, округлённый наружу: закрывает и полупиксельные края исходного элемента. */
function outwardRect(rect: TemplateRect, scale: number): PixelRect {
  const x = Math.floor(rect.x * scale);
  const y = Math.floor(rect.y * scale);
  return {
    x,
    y,
    width: Math.max(1, Math.ceil((rect.x + rect.width) * scale) - x),
    height: Math.max(1, Math.ceil((rect.y + rect.height) * scale) - y),
  };
}

function exportFrame(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Не удалось получить изображение из canvas'));
      },
      'image/jpeg',
      quality
    );
  });
}

/** Лимит загрузки фото — 10 МБ: тяжёлый кадр дожимаем по качеству, пока не влезет. */
const UPLOAD_LIMIT_BYTES = 9 * 1024 * 1024;
const JPEG_QUALITY_STEPS = [0.92, 0.86, 0.8, 0.72] as const;

export async function canvasToUploadJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  let blob: Blob | null = null;
  for (const quality of JPEG_QUALITY_STEPS) {
    blob = await exportFrame(canvas, quality);
    if (blob.size <= UPLOAD_LIMIT_BYTES) return blob;
  }
  return blob as Blob;
}
