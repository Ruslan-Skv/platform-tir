import { type PhotoSource, photoSourceSize } from '@/features/photo-template/lib/photo-source';

import { DEFAULT_TONE } from '../model/photo-edit.defaults';
import type { PhotoEdit } from '../model/photo-edit.types';
import { toneEquals } from '../model/presets';
import { applyBlurRegions, blurMargin } from './blur-regions';
import { canvasContext, canvasToBlob, createCanvas, reduceByHalving } from './canvas-utils';
import { EXPORT_FORMATS, type ExportFormat, exportFormatInfo } from './export-photo';
import { type Size, photoGeometry } from './geometry';
import { drawOverlays } from './overlays';
import { type ToneLevels, autoLevels, luminanceHistogram, processTone } from './tone';

export type PhotoRenderMode = 'output' | 'straightened';

export interface RenderPhotoOptions {
  /** Наибольшая сторона результата, px */
  maxSide: number;
  /**
   * output — готовый кадр с надписями;
   * straightened — весь выпрямленный снимок, чтобы кадрировать и мазать кистью
   */
  mode?: PhotoRenderMode;
  /** Готовый canvas — чтобы не создавать новый на каждое движение */
  target?: HTMLCanvasElement;
  /** Картинки логотипов по id надписи */
  images?: ReadonlyMap<string, ImageBitmap | HTMLImageElement>;
}

export interface RenderedPhoto {
  canvas: HTMLCanvasElement;
  /** Автоматические уровни, рассчитанные по снимку; null — «Авто» выключено */
  autoLevels: ToneLevels | null;
}

const NO_IMAGES: ReadonlyMap<string, ImageBitmap | HTMLImageElement> = new Map();
type Matrix = [number, number, number, number];

/** Поворот на угол в экранных координатах (y вниз): положительный угол — по часовой стрелке. */
function rotation(degrees: number): Matrix {
  const rad = (degrees * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return [cos, sin, -sin, cos];
}

/** Матрица «сначала right, потом left» в записи холста [a, b, c, d]. */
function multiply(left: Matrix, right: Matrix): Matrix {
  const [a, b, c, d] = left;
  const [e, f, g, h] = right;
  return [a * e + c * f, b * e + d * f, a * g + c * h, b * g + d * h];
}

/** Промежуточный canvas для размытия с запасом: один на страницу, переиспользуется. */
let spareCanvas: HTMLCanvasElement | null = null;

function takeSpare(width: number, height: number): HTMLCanvasElement {
  const canvas = spareCanvas ?? createCanvas(width, height);
  spareCanvas = null;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  return canvas;
}

function releaseSpare(canvas: HTMLCanvasElement): void {
  // слишком большой не держим — займёт память всей серии
  if (canvas.width * canvas.height <= 4096 * 4096) spareCanvas = canvas;
}

/**
 * Собирает кадр из исходника и правок: поворот и отражение → выравнивание → кадр →
 * размытые участки → тон и эффекты → надписи и логотипы.
 * Одна и та же функция даёт и уменьшенное превью, и кадр в полном разрешении.
 */
export function renderPhoto(
  source: PhotoSource,
  edit: PhotoEdit,
  options: RenderPhotoOptions
): RenderedPhoto {
  const mode = options.mode ?? 'output';
  const sourceSize = photoSourceSize(source);
  const geometry = photoGeometry(sourceSize, edit);
  // в режиме кадрирования показываем весь выпрямленный снимок, включая пустые углы
  const crop = mode === 'straightened' ? null : geometry.crop;
  const frame = crop ? geometry.frame : geometry.straightened;
  const scale = Math.min(1, options.maxSide / Math.max(frame.width, frame.height));
  const frameWidth = Math.max(1, Math.round(frame.width * scale));
  const frameHeight = Math.max(1, Math.round(frame.height * scale));
  const imageSize = {
    width: geometry.straightened.width * scale,
    height: geometry.straightened.height * scale,
  };
  const margin =
    edit.blurs.length > 0
      ? Math.min(
          blurMargin(edit.blurs, imageSize.width),
          Math.ceil(Math.min(frameWidth, frameHeight) / 2)
        )
      : 0;

  const output = options.target ?? createCanvas(frameWidth, frameHeight);
  if (output.width !== frameWidth) output.width = frameWidth;
  if (output.height !== frameHeight) output.height = frameHeight;
  // с размытием работаем на поле шире кадра: у края размытие берёт настоящие пиксели
  const work = margin > 0 ? takeSpare(frameWidth + margin * 2, frameHeight + margin * 2) : output;
  const g = canvasContext(work, { read: true });
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, work.width, work.height);

  // поворот, отражение и выравнивание — одним рисованием: исходник → выпрямленный снимок
  const flip: Matrix = [edit.flipX ? -1 : 1, 0, 0, edit.flipY ? -1 : 1];
  const matrix = multiply(rotation(edit.straighten), multiply(flip, rotation(edit.rotation)));
  // поворот идёт вокруг центра исходника
  const centre = { x: sourceSize.width / 2, y: sourceSize.height / 2 };
  const [a, b, c, d] = matrix;
  const cropOffset = crop
    ? { x: crop.x * geometry.straightened.width, y: crop.y * geometry.straightened.height }
    : { x: 0, y: 0 };
  const straightenedCentre = {
    x: geometry.straightened.width / 2,
    y: geometry.straightened.height / 2,
  };
  // крупное уменьшение идёт шагами по два — исходник заранее уменьшен в reduced.factor раз
  const reduced = reduceByHalving(source, scale);
  const factor = reduced.factor;
  g.setTransform(
    (scale * a) / factor,
    (scale * b) / factor,
    (scale * c) / factor,
    (scale * d) / factor,
    scale * (straightenedCentre.x - cropOffset.x - a * centre.x - c * centre.y) + margin,
    scale * (straightenedCentre.y - cropOffset.y - b * centre.x - d * centre.y) + margin
  );
  g.drawImage(reduced.image, 0, 0);
  g.setTransform(1, 0, 0, 1, 0, 0);

  if (edit.blurs.length > 0) {
    applyBlurRegions(work, edit.blurs, imageSize, {
      x: margin - cropOffset.x * scale,
      y: margin - cropOffset.y * scale,
    });
  }

  const out = canvasContext(output, { read: true });
  if (work !== output) {
    out.clearRect(0, 0, frameWidth, frameHeight);
    out.drawImage(work, -margin, -margin);
    releaseSpare(work);
  }

  // виньетка и надписи относятся к готовому кадру — в режиме кадрирования их нет
  const vignette = mode === 'straightened' ? 0 : edit.vignette;
  let autoLevelsValue: ToneLevels | null = null;
  if (!toneEquals(edit.tone, DEFAULT_TONE) || edit.sharpen > 0 || vignette > 0) {
    const image = out.getImageData(0, 0, frameWidth, frameHeight);
    if (edit.tone.auto) autoLevelsValue = autoLevels(luminanceHistogram(image.data));
    processTone(image.data, frameWidth, frameHeight, {
      tone: edit.tone,
      autoLevels: autoLevelsValue,
      sharpen: edit.sharpen,
      vignette,
    });
    out.putImageData(image, 0, 0);
  }
  if (mode !== 'straightened' && edit.overlays.length > 0) {
    drawOverlays(out, frameWidth, frameHeight, edit.overlays, options.images ?? NO_IMAGES);
  }
  return { canvas: output, autoLevels: autoLevelsValue };
}

export interface PhotoFileOptions {
  format: ExportFormat;
  quality: number;
  /** Длинная сторона, px; null — исходный размер */
  maxSide: number | null;
}

export interface RenderedPhotoFile {
  blob: Blob;
  /** Формат, в котором файл получился на самом деле (браузер мог не понять WebP) */
  format: ExportFormat;
  width: number;
  height: number;
}

/** Обработанный снимок в файл — в полном разрешении или уменьшенный по длинной стороне. */
export async function renderPhotoFile(
  source: PhotoSource,
  edit: PhotoEdit,
  options: PhotoFileOptions,
  images?: ReadonlyMap<string, ImageBitmap | HTMLImageElement>
): Promise<RenderedPhotoFile> {
  const info = exportFormatInfo(options.format);
  const { canvas } = renderPhoto(source, edit, {
    maxSide: options.maxSide ?? Number.POSITIVE_INFINITY,
    images,
  });
  const blob = await canvasToBlob(canvas, info.mime, info.hasQuality ? options.quality : undefined);
  const format = EXPORT_FORMATS.find((item) => item.mime === blob.type) ?? info;
  return { blob, format: format.id, width: canvas.width, height: canvas.height };
}

/** Размер готового кадра в пикселях исходника — для подсказки перед экспортом. */
export function photoFrameSize(source: PhotoSource, edit: PhotoEdit): Size {
  return photoGeometry(photoSourceSize(source), edit).frame;
}
