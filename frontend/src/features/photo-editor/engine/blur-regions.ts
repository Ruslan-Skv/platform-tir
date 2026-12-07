import type { BlurStroke } from '../model/photo-edit.types';
import { boxBlurRgb } from './blur-pixels';
import { canvasContext, createCanvas } from './canvas-utils';

/** Сигма размытия — доля радиуса кисти: кисть толще — размытие сильнее */
const BLUR_STRENGTH = 0.5;
/** Запас вокруг кадра в сигмах: дальше гауссово размытие почти ничего не меняет */
const MARGIN_SIGMAS = 3;

const supportsFilter =
  typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;

/** Сигма размытия мазка в пикселях при данной ширине снимка. */
export function strokeSigma(stroke: BlurStroke, imageWidth: number): number {
  return ((stroke.size * imageWidth) / 2) * BLUR_STRENGTH;
}

/** Запас вокруг кадра, px: размытие у края должно брать настоящие пиксели, а не прозрачность. */
export function blurMargin(strokes: readonly BlurStroke[], imageWidth: number): number {
  let widest = 0;
  for (const stroke of strokes) widest = Math.max(widest, strokeSigma(stroke, imageWidth));
  return Math.ceil(widest * MARGIN_SIGMAS);
}

interface BlurGroup {
  sigma: number;
  strokes: BlurStroke[];
}

/** Мазки одной сигмы размываются одним проходом. */
function groupBySigma(strokes: readonly BlurStroke[], imageWidth: number): BlurGroup[] {
  const groups = new Map<number, BlurStroke[]>();
  for (const stroke of strokes) {
    const sigma = Math.max(1, Math.round(strokeSigma(stroke, imageWidth)));
    const group = groups.get(sigma);
    if (group) group.push(stroke);
    else groups.set(sigma, [stroke]);
  }
  return Array.from(groups, ([sigma, items]) => ({ sigma, strokes: items }));
}

/** Кисть с мягким краем: в центре непрозрачная, к краю сходит на нет. */
function stamp(context: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, 'rgba(0, 0, 0, 1)');
  gradient.addColorStop(0.55, 'rgba(0, 0, 0, 1)');
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
  context.fillStyle = gradient;
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fill();
}

/** Маска мазков — непрозрачный след кисти на прозрачном; той же величины, что и снимок. */
function paintMask(
  group: BlurGroup,
  size: { width: number; height: number },
  origin: { x: number; y: number },
  width: number,
  height: number
): HTMLCanvasElement {
  const mask = createCanvas(width, height);
  const context = canvasContext(mask);
  for (const stroke of group.strokes) {
    const radius = Math.max(2, (stroke.size * size.width) / 2);
    // шаг — четверть радиуса: след кисти сплошной
    const step = Math.max(1, radius / 4);
    let previous: { x: number; y: number } | null = null;
    for (const point of stroke.points) {
      const target = { x: origin.x + point.x * size.width, y: origin.y + point.y * size.height };
      if (!previous) {
        stamp(context, target.x, target.y, radius);
      } else {
        const length = Math.hypot(target.x - previous.x, target.y - previous.y);
        const count = Math.max(1, Math.ceil(length / step));
        for (let i = 1; i <= count; i += 1) {
          stamp(
            context,
            previous.x + ((target.x - previous.x) * i) / count,
            previous.y + ((target.y - previous.y) * i) / count,
            radius
          );
        }
      }
      previous = target;
    }
  }
  return mask;
}

/** Размытая копия снимка; у краёв сходит на нет, поэтому кадр лежит с запасом от них. */
function blurCanvas(canvas: HTMLCanvasElement, sigma: number): HTMLCanvasElement {
  const blurred = createCanvas(canvas.width, canvas.height);
  const context = canvasContext(blurred);
  if (supportsFilter) {
    context.filter = `blur(${sigma}px)`;
    context.drawImage(canvas, 0, 0);
    context.filter = 'none';
    return blurred;
  }
  context.drawImage(canvas, 0, 0);
  const image = context.getImageData(0, 0, blurred.width, blurred.height);
  boxBlurRgb(image.data, blurred.width, blurred.height, sigma);
  context.putImageData(image, 0, 0);
  return blurred;
}

/**
 * Размывает на canvas помеченные кистью участки — поверх готового снимка.
 * size — размер снимка в px этого canvas; origin — где в canvas лежит его левый верхний угол.
 */
export function applyBlurRegions(
  canvas: HTMLCanvasElement,
  strokes: readonly BlurStroke[],
  size: { width: number; height: number },
  origin: { x: number; y: number }
): void {
  if (strokes.length === 0 || canvas.width < 2 || canvas.height < 2) return;
  const context = canvasContext(canvas, { read: true });
  for (const group of groupBySigma(strokes, size.width)) {
    const layer = blurCanvas(canvas, group.sigma);
    const layerContext = canvasContext(layer);
    layerContext.globalCompositeOperation = 'destination-in';
    layerContext.drawImage(paintMask(group, size, origin, canvas.width, canvas.height), 0, 0);
    context.drawImage(layer, 0, 0);
  }
}
