import { clamp01 } from '@/features/photo-template/lib/color-utils';
import { cssFontFamily, ensureTextFontReady } from '@/features/photo-template/lib/fonts';

import { OVERLAY_MARGIN, TEXT_LINE_HEIGHT } from '../model/photo-edit.defaults';
import type { OverlayItem, TextOverlay } from '../model/photo-edit.types';

export type AlignHorizontal = 'left' | 'center' | 'right';
export type AlignVertical = 'top' | 'middle' | 'bottom';

/** Прямоугольник надписи или логотипа на кадре, px */
export interface OverlayBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function textLines(overlay: TextOverlay): string[] {
  return overlay.text.split(/\r\n|\r|\n/);
}

export function textFont(overlay: TextOverlay, frameWidth: number): string {
  const style = overlay.italic ? 'italic ' : '';
  return `${style}${overlay.fontWeight} ${overlay.size * frameWidth}px ${cssFontFamily(overlay.fontFamily)}`;
}

/** Высота надписи: строки по высоте шрифта с межстрочным интервалом. */
export function textHeight(overlay: TextOverlay, frameWidth: number): number {
  return textLines(overlay).length * overlay.size * frameWidth * TEXT_LINE_HEIGHT;
}

let measureContext: CanvasRenderingContext2D | null | undefined;

/** Контекст только для измерения текста — один на страницу. */
function measurer(): CanvasRenderingContext2D | null {
  if (measureContext === undefined) {
    measureContext =
      typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  }
  return measureContext;
}

/** Ширина самой длинной строки надписи, px. Пока шрифт не загружен, меряется запасным. */
export function textWidth(overlay: TextOverlay, frameWidth: number): number {
  const context = measurer();
  if (!context || !overlay.text.trim()) return 0;
  context.font = textFont(overlay, frameWidth);
  let widest = 0;
  for (const line of textLines(overlay)) {
    widest = Math.max(widest, context.measureText(line).width);
  }
  return widest;
}

/** Где на кадре лежит надпись или логотип: x и y — их левый верхний угол. */
export function overlayBox(
  overlay: OverlayItem,
  frameWidth: number,
  frameHeight: number
): OverlayBox {
  if (overlay.type === 'text') {
    return {
      x: overlay.x * frameWidth,
      y: overlay.y * frameHeight,
      width: textWidth(overlay, frameWidth),
      height: textHeight(overlay, frameWidth),
    };
  }
  const width = overlay.width * frameWidth;
  return {
    x: overlay.x * frameWidth,
    y: overlay.y * frameHeight,
    width,
    height: overlay.aspect > 0 ? width / overlay.aspect : width,
  };
}

/**
 * Ставит надпись или логотип к краю или центру кадра с небольшим отступом.
 * box — размер элемента в долях сторон кадра (обе координаты задаются заново).
 */
export function alignOverlay<T extends OverlayItem>(
  overlay: T,
  box: { width: number; height: number },
  horizontal: AlignHorizontal,
  vertical: AlignVertical
): T {
  const x =
    horizontal === 'left'
      ? OVERLAY_MARGIN
      : horizontal === 'center'
        ? (1 - box.width) / 2
        : 1 - OVERLAY_MARGIN - box.width;
  const y =
    vertical === 'top'
      ? OVERLAY_MARGIN
      : vertical === 'middle'
        ? (1 - box.height) / 2
        : 1 - OVERLAY_MARGIN - box.height;
  return { ...overlay, x, y };
}

/** Дожидается шрифтов надписей — иначе на canvas они нарисуются запасным. */
export async function ensureOverlayFonts(overlays: readonly OverlayItem[]): Promise<void> {
  const fonts = new Map<string, TextOverlay>();
  for (const overlay of overlays) {
    if (overlay.type === 'text') {
      fonts.set(`${overlay.fontFamily}|${overlay.fontWeight}|${overlay.italic}`, overlay);
    }
  }
  await Promise.all(
    Array.from(fonts.values(), (overlay) =>
      ensureTextFontReady(overlay.fontFamily, overlay.fontWeight, overlay.italic)
    )
  );
}

/** Рисует надписи и логотипы поверх готового кадра; images — загруженные картинки логотипов по id. */
export function drawOverlays(
  context: CanvasRenderingContext2D,
  frameWidth: number,
  frameHeight: number,
  overlays: readonly OverlayItem[],
  images: ReadonlyMap<string, ImageBitmap | HTMLImageElement>
): void {
  for (const overlay of overlays) {
    context.globalAlpha = clamp01(overlay.opacity);
    if (overlay.type === 'logo') {
      const image = images.get(overlay.id);
      if (!image) continue;
      const box = overlayBox(overlay, frameWidth, frameHeight);
      context.drawImage(image, box.x, box.y, box.width, box.height);
      continue;
    }
    const fontPx = overlay.size * frameWidth;
    context.font = textFont(overlay, frameWidth);
    context.textAlign = 'left';
    context.textBaseline = 'top';
    context.fillStyle = overlay.color;
    context.shadowColor = `rgba(0, 0, 0, ${overlay.shadow > 0 ? 0.9 * overlay.shadow : 0})`;
    context.shadowBlur = fontPx * 0.4 * overlay.shadow;
    context.shadowOffsetY = fontPx * 0.08 * overlay.shadow;
    const left = overlay.x * frameWidth;
    const top = overlay.y * frameHeight;
    textLines(overlay).forEach((line, index) => {
      context.fillText(line, left, top + index * fontPx * TEXT_LINE_HEIGHT);
    });
  }
  context.globalAlpha = 1;
  context.shadowColor = 'transparent';
  context.shadowBlur = 0;
  context.shadowOffsetY = 0;
}
