import type { PhotoFraming } from '@/shared/api/photo';

import { cssFontFamily } from './fonts';
import { computePhotoPlacement } from './framing';
import { type PhotoSource, photoSourceSize } from './photo-source';
import type { TemplateRect, TextAlign, TextVAlign } from './photo-template.types';

/** Ниже этой доли размера шрифт не уменьшаем, чтобы вместить текст, — лучше обрезать. */
export const MIN_TEXT_SCALE = 0.35;

export interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Как рисуется текст — общее для текстовых зон прежнего формата и текстовых слоёв. */
export interface TextStyle {
  text: string;
  fontFamily: string;
  /** px макета */
  fontSize: number;
  fontWeight: number;
  italic: boolean;
  underline?: boolean;
  /** Межбуквенный интервал, px макета */
  letterSpacing: number;
  /** Множитель к размеру шрифта */
  lineHeight: number;
  multiline: boolean;
  /** Уменьшать шрифт, пока текст не влезет в рамку (иначе текст обрезается) */
  autoFit?: boolean;
  color: string;
  align: TextAlign;
  vAlign: TextVAlign;
}

export function scaleRect(rect: TemplateRect, scale: number): TemplateRect {
  return {
    x: rect.x * scale,
    y: rect.y * scale,
    width: rect.width * scale,
    height: rect.height * scale,
  };
}

/** Прямоугольник, округлённый наружу: закрывает и полупиксельные края исходного элемента. */
export function outwardRect(rect: TemplateRect, scale: number): PixelRect {
  const x = Math.floor(rect.x * scale);
  const y = Math.floor(rect.y * scale);
  return {
    x,
    y,
    width: Math.max(1, Math.ceil((rect.x + rect.width) * scale) - x),
    height: Math.max(1, Math.ceil((rect.y + rect.height) * scale) - y),
  };
}

/** Прямоугольник в пикселях холста, обрезанный по границам изображения. */
export function clipPixelRect(rect: PixelRect, size: { width: number; height: number }): PixelRect {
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
 * Путь прямоугольника со скруглёнными углами в пикселях холста.
 * Вызывает beginPath — путь можно сразу залить или использовать для clip.
 */
export function roundedRectPath(
  g: CanvasRenderingContext2D,
  rect: PixelRect,
  radius: number
): void {
  const r = Math.max(0, Math.min(radius, rect.width / 2, rect.height / 2));
  g.beginPath();
  g.moveTo(rect.x + r, rect.y);
  g.lineTo(rect.x + rect.width - r, rect.y);
  g.arcTo(rect.x + rect.width, rect.y, rect.x + rect.width, rect.y + r, r);
  g.lineTo(rect.x + rect.width, rect.y + rect.height - r);
  g.arcTo(
    rect.x + rect.width,
    rect.y + rect.height,
    rect.x + rect.width - r,
    rect.y + rect.height,
    r
  );
  g.lineTo(rect.x + r, rect.y + rect.height);
  g.arcTo(rect.x, rect.y + rect.height, rect.x, rect.y + rect.height - r, r);
  g.lineTo(rect.x, rect.y + r);
  g.arcTo(rect.x, rect.y, rect.x + r, rect.y, r);
  g.closePath();
}

export function drawPhoto(
  g: CanvasRenderingContext2D,
  photo: PhotoSource,
  framing: PhotoFraming,
  area: TemplateRect,
  scale: number
): void {
  const size = photoSourceSize(photo);
  const placement = computePhotoPlacement(area, size.width, size.height, framing);
  g.drawImage(
    photo,
    placement.dx * scale,
    placement.dy * scale,
    placement.width * scale,
    placement.height * scale
  );
}

export function drawPlaceholder(
  g: CanvasRenderingContext2D,
  area: TemplateRect,
  scale: number
): void {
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

export function drawImageFit(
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

interface TextLayout {
  font: string;
  size: number;
  /** Строки, каждая — массив символов */
  lines: string[][];
  lineWidths: number[];
  lineHeight: number;
}

export function drawText(
  g: CanvasRenderingContext2D,
  style: TextStyle,
  box: TemplateRect,
  scale: number
): void {
  const rawLines = style.multiline
    ? style.text.split(/\r?\n/)
    : [style.text.replace(/\r?\n/g, ' ')];
  if (rawLines.every((line) => line.trim() === '')) return;

  const baseSize = Math.max(1, style.fontSize * scale);
  const spacing = style.letterSpacing * scale;
  const makeFont = (size: number) =>
    `${style.italic ? 'italic ' : ''}${style.fontWeight} ${size}px ${cssFontFamily(style.fontFamily)}, sans-serif`;

  // подбираем наибольший размер, при котором текст помещается в зону
  const minSize = baseSize * MIN_TEXT_SCALE;
  let layout = layoutText(g, style, rawLines, makeFont, baseSize, spacing, box.width);
  const autoFit = style.autoFit !== false;
  while (
    autoFit &&
    (layout.lines.some((_, i) => layout.lineWidths[i] > box.width) ||
      layout.lines.length * layout.lineHeight > box.height) &&
    layout.size > minSize
  ) {
    const nextSize = Math.max(minSize, layout.size - Math.max(0.5, baseSize * 0.05));
    layout = layoutText(g, style, rawLines, makeFont, nextSize, spacing, box.width);
  }

  const totalHeight = layout.lines.length * layout.lineHeight;
  const top =
    style.vAlign === 'top'
      ? box.y
      : style.vAlign === 'bottom'
        ? box.y + box.height - totalHeight
        : box.y + (box.height - totalHeight) / 2;

  g.save();
  g.beginPath();
  g.rect(box.x, box.y, box.width, box.height);
  g.clip();
  g.font = layout.font;
  g.fillStyle = style.color;
  g.textBaseline = 'middle';
  g.textAlign = 'left';

  const underlineOffset = layout.size * 0.22;
  const underlineWidth = Math.max(1, layout.size * 0.07);
  layout.lines.forEach((line, index) => {
    const lineWidth = layout.lineWidths[index];
    const left =
      style.align === 'center'
        ? box.x + (box.width - lineWidth) / 2
        : style.align === 'right'
          ? box.x + box.width - lineWidth
          : box.x;
    const y = top + layout.lineHeight * (index + 0.5);
    if (spacing === 0) {
      g.fillText(line.join(''), left, y);
    } else {
      let cursor = left;
      for (const char of line) {
        g.fillText(char, cursor, y);
        cursor += g.measureText(char).width + spacing;
      }
    }
    if (style.underline && lineWidth > 0) {
      g.fillRect(left, y + underlineOffset - underlineWidth / 2, lineWidth, underlineWidth);
    }
  });
  g.restore();
}

function layoutText(
  g: CanvasRenderingContext2D,
  style: TextStyle,
  rawLines: string[],
  makeFont: (size: number) => string,
  size: number,
  spacing: number,
  maxWidth: number
): TextLayout {
  g.save();
  g.font = makeFont(size);
  const lines = rawLines.flatMap((line) => wrapText(g, line, spacing, maxWidth, style.multiline));
  const lineWidths = lines.map((line) => measureLineWidth(g, line, spacing));
  g.restore();
  return { font: makeFont(size), size, lines, lineWidths, lineHeight: size * style.lineHeight };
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
