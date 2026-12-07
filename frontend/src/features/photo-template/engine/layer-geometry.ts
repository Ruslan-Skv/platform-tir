import type { TemplateCanvasSize } from '../document/dispatch';
import type { TemplateLayer } from '../document/types';
import type { TemplateRect } from '../lib/photo-template.types';

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export const RESIZE_HANDLES: readonly ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

export const MIN_LAYER_SIZE = 4;

export function moveRect(rect: TemplateRect, dx: number, dy: number): TemplateRect {
  return { ...rect, x: rect.x + dx, y: rect.y + dy };
}

function isCorner(handle: ResizeHandle): boolean {
  return handle.length === 2;
}

function normalizeDegrees(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

export function isAxisAligned(rotation: number): boolean {
  const normalized = normalizeDegrees(rotation);
  return normalized < 0.01 || normalized > 359.99;
}

/** Растягивание без поворота: противоположная сторона стоит на месте. */
function resizeAnchored(
  start: TemplateRect,
  handle: ResizeHandle,
  dx: number,
  dy: number,
  keepAspect: boolean
): TemplateRect {
  let left = start.x;
  let top = start.y;
  let right = start.x + start.width;
  let bottom = start.y + start.height;
  if (handle.includes('w')) left += dx;
  if (handle.includes('e')) right += dx;
  if (handle.includes('n')) top += dy;
  if (handle.includes('s')) bottom += dy;

  if (keepAspect && isCorner(handle)) {
    // масштаб — по стороне, которая изменилась сильнее
    const scaleX = start.width > 0 ? (right - left) / start.width : 1;
    const scaleY = start.height > 0 ? (bottom - top) / start.height : 1;
    const factor = Math.max(Math.abs(scaleX), Math.abs(scaleY));
    const width = Math.max(MIN_LAYER_SIZE, start.width * factor);
    const height = Math.max(MIN_LAYER_SIZE, start.height * factor);
    const anchorLeft = handle.includes('w') ? right : left;
    const anchorTop = handle.includes('n') ? bottom : top;
    left = handle.includes('w') ? anchorLeft - width : anchorLeft;
    top = handle.includes('n') ? anchorTop - height : anchorTop;
    right = left + width;
    bottom = top + height;
  }

  // не даём стороне схлопнуться: при перехлёсте фиксируем минимальный размер
  if (right - left < MIN_LAYER_SIZE) {
    if (handle.includes('w')) left = right - MIN_LAYER_SIZE;
    else right = left + MIN_LAYER_SIZE;
  }
  if (bottom - top < MIN_LAYER_SIZE) {
    if (handle.includes('n')) top = bottom - MIN_LAYER_SIZE;
    else bottom = top + MIN_LAYER_SIZE;
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Растягивание повёрнутого слоя: считаем в его собственной системе, центр остаётся на месте. */
function resizeCentered(
  start: TemplateRect,
  handle: ResizeHandle,
  localDx: number,
  localDy: number,
  keepAspect: boolean
): TemplateRect {
  let dw = 0;
  let dh = 0;
  if (handle.includes('e')) dw += localDx;
  if (handle.includes('w')) dw -= localDx;
  if (handle.includes('n')) dh -= localDy;
  if (handle.includes('s')) dh += localDy;
  let width = start.width + dw;
  let height = start.height + dh;
  if (keepAspect && isCorner(handle)) {
    const factor = Math.max(width / start.width, height / start.height);
    width = start.width * factor;
    height = start.height * factor;
  }
  width = Math.max(MIN_LAYER_SIZE, width);
  height = Math.max(MIN_LAYER_SIZE, height);
  const centerX = start.x + start.width / 2;
  const centerY = start.y + start.height / 2;
  return { x: centerX - width / 2, y: centerY - height / 2, width, height };
}

/**
 * Прямоугольник слоя после растягивания за ручку на dx/dy пикселей холста.
 * keepAspect сохраняет пропорции при растягивании за угол.
 */
export function resizeLayerRect(
  start: TemplateRect,
  handle: ResizeHandle,
  dx: number,
  dy: number,
  options: { rotation?: number; keepAspect?: boolean } = {}
): TemplateRect {
  const rotation = options.rotation ?? 0;
  if (isAxisAligned(rotation)) {
    return resizeAnchored(start, handle, dx, dy, Boolean(options.keepAspect));
  }
  // движение мыши переводим в систему слоя, повёрнутую вместе с ним
  const rad = (-rotation * Math.PI) / 180;
  const localDx = dx * Math.cos(rad) - dy * Math.sin(rad);
  const localDy = dx * Math.sin(rad) + dy * Math.cos(rad);
  return resizeCentered(start, handle, localDx, localDy, Boolean(options.keepAspect));
}

/** Угол после поворота ручкой: при snap прилипает к шагу 15°. Результат 0..360. */
export function rotationFromDrag(
  center: { x: number; y: number },
  startPointer: { x: number; y: number },
  pointer: { x: number; y: number },
  startRotation: number,
  snap: boolean
): number {
  const startAngle = Math.atan2(startPointer.y - center.y, startPointer.x - center.x);
  const angle = Math.atan2(pointer.y - center.y, pointer.x - center.x);
  let degrees = startRotation + ((angle - startAngle) * 180) / Math.PI;
  if (snap) degrees = Math.round(degrees / 15) * 15;
  return normalizeDegrees(degrees);
}

export type Alignment = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom';

/** Выравнивает слой по краю или середине холста. */
export function alignRect(
  rect: TemplateRect,
  canvas: TemplateCanvasSize,
  alignment: Alignment
): TemplateRect {
  switch (alignment) {
    case 'left':
      return { ...rect, x: 0 };
    case 'hcenter':
      return { ...rect, x: Math.round((canvas.width - rect.width) / 2) };
    case 'right':
      return { ...rect, x: canvas.width - rect.width };
    case 'top':
      return { ...rect, y: 0 };
    case 'vcenter':
      return { ...rect, y: Math.round((canvas.height - rect.height) / 2) };
    case 'bottom':
      return { ...rect, y: canvas.height - rect.height };
  }
}

/** Слой может выходить за холст частью, но не целиком. */
export function clampLayerRect(rect: TemplateRect, canvas: TemplateCanvasSize): TemplateRect {
  return {
    x: Math.min(canvas.width, Math.max(-canvas.width, rect.x)),
    y: Math.min(canvas.height, Math.max(-canvas.height, rect.y)),
    width: Math.min(canvas.width * 2, Math.max(1, rect.width)),
    height: Math.min(canvas.height * 2, Math.max(1, rect.height)),
  };
}

export interface SnapTargets {
  /** Вертикальные линии — значения x */
  x: number[];
  /** Горизонтальные линии — значения y */
  y: number[];
}

/** Линии, к которым может прилипнуть слой: края и середина холста, края и середина остальных слоёв. */
export function buildSnapTargets(
  canvas: TemplateCanvasSize,
  layers: readonly TemplateLayer[],
  excludeId: string | null
): SnapTargets {
  const x = [0, canvas.width / 2, canvas.width];
  const y = [0, canvas.height / 2, canvas.height];
  for (const layer of layers) {
    if (layer.id === excludeId || !layer.visible) continue;
    x.push(layer.x, layer.x + layer.width / 2, layer.x + layer.width);
    y.push(layer.y, layer.y + layer.height / 2, layer.y + layer.height);
  }
  return { x, y };
}

export interface SnapResult {
  rect: TemplateRect;
  /** Линии, к которым прилип слой — их показываем на холсте */
  guides: { x: number[]; y: number[] };
}

/**
 * Прилипание: из краёв и середины слоя берётся тот, что ближе всех к линии-цели,
 * если расстояние не больше threshold (px холста).
 */
export function snapRect(rect: TemplateRect, targets: SnapTargets, threshold: number): SnapResult {
  const axis = (
    values: number[],
    lines: number[]
  ): { delta: number | null; guide: number | null } => {
    let best: { delta: number; guide: number } | null = null;
    for (const value of values) {
      for (const line of lines) {
        const delta = line - value;
        if (Math.abs(delta) > threshold) continue;
        if (!best || Math.abs(delta) < Math.abs(best.delta)) best = { delta, guide: line };
      }
    }
    return best ? { delta: best.delta, guide: best.guide } : { delta: null, guide: null };
  };

  const snapX = axis([rect.x, rect.x + rect.width / 2, rect.x + rect.width], targets.x);
  const snapY = axis([rect.y, rect.y + rect.height / 2, rect.y + rect.height], targets.y);
  return {
    rect: {
      x: rect.x + (snapX.delta ?? 0),
      y: rect.y + (snapY.delta ?? 0),
      width: rect.width,
      height: rect.height,
    },
    guides: {
      x: snapX.guide !== null && snapX.delta !== null ? [snapX.guide] : [],
      y: snapY.guide !== null && snapY.delta !== null ? [snapY.guide] : [],
    },
  };
}

/**
 * Прилипание при растягивании: двигающаяся сторона подтягивается к линии-цели,
 * противоположная стоит на месте.
 */
export function snapResizedRect(
  start: TemplateRect,
  rect: TemplateRect,
  handle: ResizeHandle,
  targets: SnapTargets,
  threshold: number
): SnapResult {
  let next = rect;
  const guides = { x: [] as number[], y: [] as number[] };

  const pull = (value: number, lines: number[], apply: (shifted: number) => void): void => {
    let best: { delta: number; guide: number } | null = null;
    for (const line of lines) {
      const delta = line - value;
      if (Math.abs(delta) > threshold) continue;
      if (!best || Math.abs(delta) < Math.abs(best.delta)) best = { delta, guide: line };
    }
    if (!best) return;
    apply(best.delta);
  };

  if (handle.includes('w')) {
    pull(next.x, targets.x, (delta) => {
      next = { x: next.x + delta, y: next.y, width: next.width - delta, height: next.height };
      guides.x.push(next.x);
    });
  } else if (handle.includes('e')) {
    pull(next.x + next.width, targets.x, (delta) => {
      next = { ...next, width: next.width + delta };
      guides.x.push(next.x + next.width);
    });
  }
  if (handle.includes('n')) {
    pull(next.y, targets.y, (delta) => {
      next = { x: next.x, y: next.y + delta, width: next.width, height: next.height - delta };
      guides.y.push(next.y);
    });
  } else if (handle.includes('s')) {
    pull(next.y + next.height, targets.y, (delta) => {
      next = { ...next, height: next.height + delta };
      guides.y.push(next.y + next.height);
    });
  }

  return { rect: next, guides };
}
