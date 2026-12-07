import { ICON_VIEWBOX, type IconDef } from '../assets/icons';
import type { PixelRect } from '../lib/canvas-draw';

/** Иконка набора рисуется дорожками Path2D в квадрат 24×24, вписанный в прямоугольник слоя. */
export function drawIcon(
  g: CanvasRenderingContext2D,
  icon: IconDef | undefined,
  box: PixelRect,
  color: string,
  filled: boolean,
  /** Толщина линий относительно штатной */
  strokeScale: number
): void {
  g.save();
  if (!icon || typeof Path2D === 'undefined') {
    // иконки нет в наборе (например, шаблон принесли с другой версии) — намечаем место
    g.strokeStyle = '#9ca3af';
    g.setLineDash([4, 3]);
    g.lineWidth = 1;
    g.strokeRect(box.x + 0.5, box.y + 0.5, Math.max(0, box.width - 1), Math.max(0, box.height - 1));
    g.restore();
    return;
  }

  const scale = Math.max(0.0001, Math.min(box.width, box.height) / ICON_VIEWBOX);
  g.translate(
    box.x + (box.width - ICON_VIEWBOX * scale) / 2,
    box.y + (box.height - ICON_VIEWBOX * scale) / 2
  );
  g.scale(scale, scale);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineWidth = 2 * Math.max(0.1, strokeScale);
  for (const d of icon.paths) {
    const path = new Path2D(d);
    if (filled) g.fill(path);
    g.stroke(path);
  }
  g.restore();
}
