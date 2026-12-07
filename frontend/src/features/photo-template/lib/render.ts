import type { PhotoFraming } from '@/shared/api/photo';

import {
  type PixelRect,
  clipPixelRect,
  drawImageFit,
  drawPhoto,
  drawPlaceholder,
  drawText,
  outwardRect,
  scaleRect,
} from './canvas-draw';
import {
  applyColorReplacements,
  compileColorReplacements,
  isEffectiveColorRule,
} from './color-replacement';
import { parseHexColor } from './color-utils';
import type { PhotoSource } from './photo-source';
import type { PhotoTemplateConfig, TemplateRect, TemplateZone } from './photo-template.types';
import { pickZoneCoverMaterial } from './pixel-material';

// Материал подложки общий для обоих движков: прежнего (PNG-макет) и слоёв
export { pickZoneCoverMaterial, type ZoneCoverMaterial } from './pixel-material';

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

export interface CanvasSize {
  width: number;
  height: number;
}

export function createRenderContext(
  config: PhotoTemplateConfig,
  assets: TemplateAssets
): TemplateRenderContext {
  return { config, assets, baseCache: new Map() };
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
  photo?: PhotoSource | null;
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
  const canvas = prepareCanvas(options.target, size);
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

/** Берёт готовый canvas нужного размера или создаёт новый. */
export function prepareCanvas(
  target: HTMLCanvasElement | undefined,
  size: CanvasSize
): HTMLCanvasElement {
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

/** Пересекает прямоугольник зоны с холстом; наружное округление — чтобы по краю не осталась кайма. */
function zonePixelRect(zone: TemplateZone, scale: number, size: CanvasSize): PixelRect {
  return clipPixelRect(outwardRect(zone, scale), size);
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
