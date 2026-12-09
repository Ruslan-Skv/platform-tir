import type { PhotoFraming } from '@/shared/api/photo';

import { findIcon } from '../assets/icons';
import type { CanvasBackground, LayerShadow, PhotoLayer, TemplateLayer } from '../document/types';
import {
  type PixelRect,
  drawImageFit,
  drawPhoto,
  drawPlaceholder,
  drawText,
  roundedRectPath,
} from '../lib/canvas-draw';
import {
  applyColorReplacements,
  compileColorReplacements,
  isEffectiveColorRule,
} from '../lib/color-replacement';
import type { PhotoSource } from '../lib/photo-source';
import type { TemplateRect } from '../lib/photo-template.types';
import type { PixelSize } from '../lib/pixel-material';
import { drawIcon } from './draw-icon';
import { type PictureBackdrop, applyRectFills, resolveBackdropFills } from './picture-pixels';
import type { SceneOp } from './scene';

export interface PaintDeps {
  /** Размер холста в единицах макета */
  canvas: { width: number; height: number };
  scale: number;
  /** Картинки слоёв и фона по адресу src */
  images: ReadonlyMap<string, HTMLImageElement>;
  /** Готовые картинки слоёв по ключу «слой + подложки + замены»; переживают повторные отрисовки */
  baseCache: Map<string, HTMLCanvasElement>;
  photo?: PhotoSource | null;
  framing?: PhotoFraming | null;
  /** Нейтральная заглушка вместо снимка */
  placeholder?: boolean;
}

/** Применяет операции сцены к контексту canvas. */
export function paintScene(
  g: CanvasRenderingContext2D,
  ops: readonly SceneOp[],
  deps: PaintDeps
): void {
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  for (const op of ops) {
    if (op.op === 'background') {
      paintBackground(g, op.background, deps);
    } else if (op.op === 'erasePhoto') {
      erasePhoto(g, op.layer, deps.scale);
    } else {
      paintLayer(g, op.layer, op.backdrops, deps);
    }
  }
}

function toPixels(rect: TemplateRect, scale: number): PixelRect {
  return {
    x: rect.x * scale,
    y: rect.y * scale,
    width: rect.width * scale,
    height: rect.height * scale,
  };
}

/** CSS-соглашение: 0° — снизу вверх, 90° — слева направо. Градиент накрывает весь прямоугольник. */
function createGradient(
  g: CanvasRenderingContext2D,
  fill: { from: string; to: string; angle: number },
  box: PixelRect
): CanvasGradient {
  const rad = (fill.angle * Math.PI) / 180;
  const dirX = Math.sin(rad);
  const dirY = -Math.cos(rad);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const half = (Math.abs(box.width * dirX) + Math.abs(box.height * dirY)) / 2;
  const gradient = g.createLinearGradient(
    cx - dirX * half,
    cy - dirY * half,
    cx + dirX * half,
    cy + dirY * half
  );
  gradient.addColorStop(0, fill.from);
  gradient.addColorStop(1, fill.to);
  return gradient;
}

function paintBackground(
  g: CanvasRenderingContext2D,
  background: CanvasBackground,
  deps: PaintDeps
): void {
  const full = { x: 0, y: 0, width: deps.canvas.width, height: deps.canvas.height };
  const box = toPixels(full, deps.scale);
  g.save();
  if (background.type === 'image') {
    // поля при «вписать» и время до загрузки файла заливаем белым: JPEG не хранит прозрачность
    g.fillStyle = '#ffffff';
    g.fillRect(box.x, box.y, box.width, box.height);
    const image = deps.images.get(background.src);
    if (image) drawImageFit(g, image, full, background.fit);
  } else {
    g.fillStyle =
      background.type === 'gradient' ? createGradient(g, background, box) : background.color;
    g.fillRect(box.x, box.y, box.width, box.height);
  }
  g.restore();
}

function setShadow(g: CanvasRenderingContext2D, shadow: LayerShadow, scale: number): void {
  g.shadowColor = shadow.color;
  g.shadowBlur = shadow.blur * scale;
  g.shadowOffsetX = shadow.offsetX * scale;
  g.shadowOffsetY = shadow.offsetY * scale;
}

function clearShadow(g: CanvasRenderingContext2D): void {
  g.shadowColor = 'transparent';
  g.shadowBlur = 0;
  g.shadowOffsetX = 0;
  g.shadowOffsetY = 0;
}

/** Контур слоя: скруглённый прямоугольник, эллипс или линия со скруглёнными концами. */
function layerPath(g: CanvasRenderingContext2D, layer: TemplateLayer, scale: number): void {
  const box = toPixels(layer, scale);
  if (layer.type === 'shape' && layer.shape === 'ellipse') {
    g.beginPath();
    g.ellipse(
      box.x + box.width / 2,
      box.y + box.height / 2,
      Math.max(0, box.width / 2),
      Math.max(0, box.height / 2),
      0,
      0,
      Math.PI * 2
    );
    return;
  }
  const radius =
    layer.type === 'shape' && layer.shape === 'line'
      ? Math.min(box.width, box.height) / 2
      : layer.cornerRadius * scale;
  roundedRectPath(g, box, radius);
}

function paintLayer(
  g: CanvasRenderingContext2D,
  layer: TemplateLayer,
  backdrops: readonly PictureBackdrop[],
  deps: PaintDeps
): void {
  const { scale } = deps;
  const box = toPixels(layer, scale);
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;

  g.save();
  // у места под фото нет собственной прозрачности: снимок под рамкой всегда непрозрачный
  g.globalAlpha = layer.type === 'photo' ? 1 : layer.opacity;
  if (layer.blend !== 'normal') g.globalCompositeOperation = layer.blend;
  if (layer.rotation !== 0) {
    g.translate(centerX, centerY);
    g.rotate((layer.rotation * Math.PI) / 180);
    g.translate(-centerX, -centerY);
  }

  if (layer.type === 'photo') {
    paintPhoto(g, layer, deps);
  } else if (layer.type === 'picture') {
    paintPicture(g, layer, backdrops, deps);
  } else if (layer.type === 'shape') {
    paintShape(g, layer, scale);
  } else if (layer.type === 'icon') {
    if (layer.shadow) setShadow(g, layer.shadow, scale);
    drawIcon(g, findIcon(layer.iconId), box, layer.color, layer.filled, layer.strokeScale);
  } else {
    if (layer.shadow) setShadow(g, layer.shadow, scale);
    drawText(g, layer, box, scale);
  }

  paintStroke(g, layer, scale);
  g.restore();
}

function paintPhoto(g: CanvasRenderingContext2D, layer: PhotoLayer, deps: PaintDeps): void {
  const { scale, photo, framing } = deps;
  const hasContent = Boolean(photo && framing) || Boolean(deps.placeholder);
  // тень отбрасывает контур места: тень самого снимка обрезалась бы вместе с ним
  if (layer.shadow && hasContent) {
    g.save();
    setShadow(g, layer.shadow, scale);
    g.fillStyle = '#000000';
    layerPath(g, layer, scale);
    g.fill();
    g.restore();
  }
  g.save();
  layerPath(g, layer, scale);
  g.clip();
  const area = { x: layer.x, y: layer.y, width: layer.width, height: layer.height };
  if (photo && framing) drawPhoto(g, photo, framing, area, scale);
  else if (deps.placeholder) drawPlaceholder(g, area, scale);
  g.restore();
}

function paintShape(g: CanvasRenderingContext2D, layer: TemplateLayer, scale: number): void {
  if (layer.type !== 'shape' || layer.fill.type === 'none') return;
  const box = toPixels(layer, scale);
  if (layer.shadow) setShadow(g, layer.shadow, scale);
  g.fillStyle =
    layer.fill.type === 'gradient' ? createGradient(g, layer.fill, box) : layer.fill.color;
  layerPath(g, layer, scale);
  g.fill();
}

function paintPicture(
  g: CanvasRenderingContext2D,
  layer: TemplateLayer,
  backdrops: readonly PictureBackdrop[],
  deps: PaintDeps
): void {
  if (layer.type !== 'picture') return;
  const { scale } = deps;
  const box = toPixels(layer, scale);
  const canvas = pictureCanvas(layer, box, backdrops, deps);
  if (!canvas) {
    // картинка не загрузилась — закрашенное место, чтобы слой не пропал молча
    g.fillStyle = '#e5e7eb';
    g.fillRect(box.x, box.y, box.width, box.height);
    return;
  }
  const clip = layer.cornerRadius * scale > 0.5;
  if (layer.shadow) {
    setShadow(g, layer.shadow, scale);
    if (clip) {
      // тень обрезалась бы вместе с картинкой — её отбрасывает подложка под контуром
      g.fillStyle = '#000000';
      layerPath(g, layer, scale);
      g.fill();
      clearShadow(g);
    }
  }
  g.save();
  if (clip) {
    layerPath(g, layer, scale);
    g.clip();
  }
  g.drawImage(canvas, box.x, box.y, box.width, box.height);
  g.restore();
}

/**
 * Рисует картинку слоя в контекст размером size (px) так, как она видна в кадре:
 * вписывание, подложки слоёв выше и замены цветов.
 */
export function paintPicturePixels(
  g: CanvasRenderingContext2D,
  layer: TemplateLayer & { type: 'picture' },
  image: HTMLImageElement,
  size: PixelSize,
  backdrops: readonly PictureBackdrop[]
): void {
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  drawImageFit(g, image, { x: 0, y: 0, width: size.width, height: size.height }, layer.fit);

  const rules = layer.colorReplacements.filter(isEffectiveColorRule);
  if (backdrops.length === 0 && rules.length === 0) return;
  const imageData = g.getImageData(0, 0, size.width, size.height);
  const imageSize = { width: imageData.width, height: imageData.height };
  applyRectFills(
    imageData.data,
    imageSize,
    resolveBackdropFills(imageData.data, imageSize, layer, imageData.width / layer.width, backdrops)
  );
  applyColorReplacements(imageData.data, compileColorReplacements(rules));
  g.putImageData(imageData, 0, 0);
}

/** Слой-картинка с подложками и заменами цветов; собирается один раз и кэшируется. */
function pictureCanvas(
  layer: TemplateLayer & { type: 'picture' },
  box: PixelRect,
  backdrops: readonly PictureBackdrop[],
  deps: PaintDeps
): HTMLCanvasElement | null {
  const image = deps.images.get(layer.src);
  if (!image) return null;
  const width = Math.max(1, Math.round(box.width));
  const height = Math.max(1, Math.round(box.height));
  const size = { width, height };
  const rules = layer.colorReplacements.filter(isEffectiveColorRule);
  const key = JSON.stringify({ src: layer.src, width, height, fit: layer.fit, backdrops, rules });
  const cached = deps.baseCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const pg = canvas.getContext('2d', { willReadFrequently: true });
  if (!pg) return null;
  paintPicturePixels(pg, layer, image, size, backdrops);

  // живое превью чередуется с полным размером — держим несколько готовых вариантов
  if (deps.baseCache.size >= 12) {
    const oldest = deps.baseCache.keys().next().value;
    if (oldest !== undefined) deps.baseCache.delete(oldest);
  }
  deps.baseCache.set(key, canvas);
  return canvas;
}

function paintStroke(g: CanvasRenderingContext2D, layer: TemplateLayer, scale: number): void {
  // обводка текста и иконки — в их собственных свойствах; рамка нужна фигурам, фото и картинкам
  if (layer.type === 'text' || layer.type === 'icon') return;
  if (!layer.stroke || layer.stroke.width <= 0) return;
  g.save();
  clearShadow(g);
  g.strokeStyle = layer.stroke.color;
  g.lineWidth = layer.stroke.width * scale;
  layerPath(g, layer, scale);
  g.stroke();
  g.restore();
}

function erasePhoto(g: CanvasRenderingContext2D, layer: PhotoLayer, scale: number): void {
  g.save();
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = '#000000';
  layerPath(g, layer, scale);
  g.fill();
  g.restore();
}
