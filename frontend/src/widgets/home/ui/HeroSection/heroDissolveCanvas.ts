/**
 * Canvas-часть перехода «распад на пиксели»: загрузка картинок слайдов, средний цвет клеток сетки
 * и отрисовка квадратиков движка (heroDissolveEngine) растром. Координаты — CSS-пиксели рамки
 * слайд-шоу.
 */
import {
  type DissolveGrid,
  type DissolvePlan,
  type DissolveRect,
  createDissolveChip,
  dissolveCrack,
  sampleDissolve,
} from './heroDissolveEngine';

/** Точек усреднения на клетку сетки: 4×4 — цвет квадратика не зависит от сглаживания браузера. */
const SAMPLES_PER_CELL = 4;
/** Больше двух device px на CSS px не рисуем: на экранах ×3 это втрое больше пикселей при той же картинке. */
export const MAX_DPR = 2;

export interface LoadedImage {
  element: HTMLImageElement;
  width: number;
  height: number;
}

/** Canvas покрывает квадратную рамку слайд-шоу со стороной `box` (CSS px). */
export interface DissolveView {
  box: number;
  dpr: number;
}

export function loadSlideImage(url: string): Promise<LoadedImage> {
  return new Promise((resolve, reject) => {
    const element = new Image();
    // Чужую картинку иначе нельзя прочитать с canvas: с crossOrigin она либо отдаётся с CORS, либо не грузится
    if (/^https?:\/\//i.test(url)) {
      try {
        if (new URL(url).origin !== window.location.origin) element.crossOrigin = 'anonymous';
      } catch {
        // Некорректный адрес не загрузится — это обработает onerror
      }
    }
    element.decoding = 'async';
    element.onload = () => {
      if (element.naturalWidth > 0 && element.naturalHeight > 0) {
        resolve({ element, width: element.naturalWidth, height: element.naturalHeight });
      } else {
        reject(new Error(`Пустое изображение: ${url}`));
      }
    };
    element.onerror = () => reject(new Error(`Не удалось загрузить слайд: ${url}`));
    element.src = url;
  });
}

/** Средний цвет каждой клетки сетки. null — canvas недоступен или картинку нельзя прочитать. */
export function samplePhotoColors(
  scratch: HTMLCanvasElement,
  image: LoadedImage,
  grid: DissolveGrid,
  rect: DissolveRect
): Uint8ClampedArray | null {
  try {
    const width = grid.cols * SAMPLES_PER_CELL;
    const height = grid.rows * SAMPLES_PER_CELL;
    scratch.width = width;
    scratch.height = height;
    const context = scratch.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(
      image.element,
      ((rect.left - grid.left) / grid.cellWidth) * SAMPLES_PER_CELL,
      ((rect.top - grid.top) / grid.cellHeight) * SAMPLES_PER_CELL,
      (rect.width / grid.cellWidth) * SAMPLES_PER_CELL,
      (rect.height / grid.cellHeight) * SAMPLES_PER_CELL
    );
    const data = context.getImageData(0, 0, width, height).data;

    const colors = new Uint8ClampedArray(grid.cols * grid.rows * 4);
    for (let row = 0; row < grid.rows; row += 1) {
      for (let col = 0; col < grid.cols; col += 1) {
        let red = 0;
        let green = 0;
        let blue = 0;
        let coverage = 0;
        for (let sy = 0; sy < SAMPLES_PER_CELL; sy += 1) {
          for (let sx = 0; sx < SAMPLES_PER_CELL; sx += 1) {
            const offset =
              ((row * SAMPLES_PER_CELL + sy) * width + col * SAMPLES_PER_CELL + sx) * 4;
            const alpha = data[offset + 3];
            red += data[offset] * alpha;
            green += data[offset + 1] * alpha;
            blue += data[offset + 2] * alpha;
            coverage += alpha;
          }
        }
        // Половина клетки и больше занята картинкой — клетка есть
        if (coverage < SAMPLES_PER_CELL * SAMPLES_PER_CELL * 128) continue;
        const target = (row * grid.cols + col) * 4;
        colors[target] = red / coverage;
        colors[target + 1] = green / coverage;
        colors[target + 2] = blue / coverage;
        colors[target + 3] = 255;
      }
    }
    return colors;
  } catch {
    return null;
  }
}

// Пиксель ImageData читаем и пишем одним 32-битным словом; где в нём лежит каждый канал — зависит от порядка байтов
const PROBE = new Uint32Array(new Uint8Array([0x12, 0x34, 0x56, 0x78]).buffer);
const LITTLE_ENDIAN = PROBE[0] === 0x78563412;
const SHIFT_RED = LITTLE_ENDIAN ? 0 : 24;
const SHIFT_GREEN = LITTLE_ENDIAN ? 8 : 16;
const SHIFT_BLUE = LITTLE_ENDIAN ? 16 : 8;
const SHIFT_ALPHA = LITTLE_ENDIAN ? 24 : 0;
/** Цвет без прозрачности. */
const COLOR_MASK = ~((255 << SHIFT_ALPHA) | 0);

const packColor = (red: number, green: number, blue: number) =>
  (red << SHIFT_RED) | (green << SHIFT_GREEN) | (blue << SHIFT_BLUE) | (255 << SHIFT_ALPHA);

/** Цвета квадратиков на местах: 32-битный пиксель исходного и нового фото для каждой клетки. */
export type DissolveColors = { from: Uint32Array; to: Uint32Array };

export function buildDissolveColors(plan: DissolvePlan): DissolveColors {
  const from = new Uint32Array(plan.particles.length);
  const to = new Uint32Array(plan.particles.length);
  plan.particles.forEach((particle, index) => {
    from[index] = packColor(particle.fromRed, particle.fromGreen, particle.fromBlue);
    to[index] = packColor(particle.toRed, particle.toGreen, particle.toBlue);
  });
  return { from, to };
}

export interface DissolveRaster {
  /** Не рисовать за этими краями фото (device px). */
  setClip(left: number, top: number, right: number, bottom: number): void;
  /** Очистить растр. */
  clear(): void;
  /** Квадратик: границы в device px, цвет — непрозрачный пиксель, прозрачность 0…1. */
  draw(
    left: number,
    top: number,
    right: number,
    bottom: number,
    color: number,
    alpha: number
  ): void;
  /** Выложить растр на canvas. */
  flush(context: CanvasRenderingContext2D): void;
}

/**
 * Растр перехода: квадратиков десятки тысяч, и примитивами canvas их не нарисовать за кадр.
 * Край квадратика сглаживается долей пикселя, которую он занимает: на обычном экране (CSS px =
 * device px) иначе квадратик в полтора пикселя мелькал бы размером.
 */
export function createDissolveRaster(context: CanvasRenderingContext2D): DissolveRaster | null {
  const canvas = context.canvas;
  const width = canvas.width;
  const height = canvas.height;
  if (width <= 0 || height <= 0) return null;
  let image: ImageData;
  let pixels: Uint32Array;
  try {
    image = context.createImageData(width, height);
    pixels = new Uint32Array(image.data.buffer, image.data.byteOffset, image.data.byteLength / 4);
  } catch {
    return null;
  }
  // Какую долю пикселя занимает квадратик в каждом столбце
  const columns = new Float64Array(width);
  const clip = { left: 0, top: 0, right: width, bottom: height };

  return {
    setClip(left, top, right, bottom) {
      clip.left = left;
      clip.top = top;
      clip.right = right;
      clip.bottom = bottom;
    },
    clear() {
      pixels.fill(0);
    },
    draw(left, top, right, bottom, color, alpha) {
      const firstX = Math.max(clip.left, Math.floor(left));
      const lastX = Math.min(clip.right - 1, Math.ceil(right) - 1);
      const firstY = Math.max(clip.top, Math.floor(top));
      const lastY = Math.min(clip.bottom - 1, Math.ceil(bottom) - 1);
      if (firstX > lastX || firstY > lastY) return;

      for (let x = firstX; x <= lastX; x += 1) {
        columns[x] = Math.min(x + 1, right) - Math.max(x, left);
      }
      const red = (color >>> SHIFT_RED) & 255;
      const green = (color >>> SHIFT_GREEN) & 255;
      const blue = (color >>> SHIFT_BLUE) & 255;
      const solid = color & COLOR_MASK;

      for (let y = firstY; y <= lastY; y += 1) {
        const rowCover = (Math.min(y + 1, bottom) - Math.max(y, top)) * alpha;
        if (rowCover <= 0) continue;
        let offset = y * width + firstX;
        for (let x = firstX; x <= lastX; x += 1, offset += 1) {
          const cover = columns[x] * rowCover;
          if (cover <= 0) continue;
          if (cover >= 1) {
            pixels[offset] = color;
            continue;
          }
          const under = (pixels[offset] >>> SHIFT_ALPHA) & 255;
          // Свободного места в пикселе осталось не больше
          const weight = Math.min(255 - under, (cover * 255 + 0.5) | 0);
          if (under === 0) {
            pixels[offset] = solid | (weight << SHIFT_ALPHA);
            continue;
          }
          // Соседние квадратики делят пиксель: цвета смешиваются пропорционально покрытию
          const previous = pixels[offset];
          const total = under + weight;
          const share = 1 / total;
          const mixedRed = ((((previous >>> SHIFT_RED) & 255) * under + red * weight) * share) | 0;
          const mixedGreen =
            ((((previous >>> SHIFT_GREEN) & 255) * under + green * weight) * share) | 0;
          const mixedBlue =
            ((((previous >>> SHIFT_BLUE) & 255) * under + blue * weight) * share) | 0;
          pixels[offset] =
            (mixedRed << SHIFT_RED) |
            (mixedGreen << SHIFT_GREEN) |
            (mixedBlue << SHIFT_BLUE) |
            (total << SHIFT_ALPHA);
        }
      }
    },
    flush(context) {
      context.putImageData(image, 0, 0);
    },
  };
}

/** Один кадр перехода: момент `time` (с) от начала. */
export function drawDissolve(
  context: CanvasRenderingContext2D,
  plan: DissolvePlan,
  colors: DissolveColors,
  view: DissolveView,
  time: number,
  raster: DissolveRaster
): void {
  const { dpr } = view;
  const { left, top, width, height } = plan.rect;
  // Квадратики не выходят за края фото; обрезка подстраховывает на случай погрешности
  raster.setClip(
    Math.round(left * dpr),
    Math.round(top * dpr),
    Math.round((left + width) * dpr),
    Math.round((top + height) * dpr)
  );
  raster.clear();

  const crack = dissolveCrack(time);
  const chip = createDissolveChip();
  const particles = plan.particles;

  for (let index = 0; index < particles.length; index += 1) {
    sampleDissolve(plan, index, time, crack, chip);
    if (chip.alpha <= 0.004) continue;
    raster.draw(
      (chip.x - chip.width / 2) * dpr,
      (chip.y - chip.height / 2) * dpr,
      (chip.x + chip.width / 2) * dpr,
      (chip.y + chip.height / 2) * dpr,
      chip.mix ? colors.to[index] : colors.from[index],
      chip.alpha
    );
  }
  raster.flush(context);
}
