import { clamp01 } from '@/features/photo-template/lib/color-utils';

import type { PhotoTone } from '../model/photo-edit.types';
import { unsharpDetail } from './sharpen';

/** Уровни: чёрная и белая точки — доли диапазона яркости 0…1 */
export interface ToneLevels {
  black: number;
  white: number;
}

/** Таблицы пересчёта каналов: новое значение канала по старому */
export interface ToneTables {
  r: Uint8ClampedArray;
  g: Uint8ClampedArray;
  b: Uint8ClampedArray;
}

/** Ползунки теней и светов не уводят точки дальше этой доли диапазона */
export const LEVELS_RANGE = 0.25;

/** При +100 экспозиции снимок во столько раз светлее */
const EXPOSURE_GAIN = 2.8;
/** Насколько теплота при +100 прибавляет красному и убавляет синему каналу */
const WARMTH_SHIFT = 22;
/** Виньетка начинает затемнять от этой доли расстояния от центра до угла */
const VIGNETTE_START = 0.35;

const LUMA_R = 0.299;
const LUMA_G = 0.587;
const LUMA_B = 0.114;

const IDENTITY: ToneTables = {
  r: Uint8ClampedArray.from({ length: 256 }, (_, value) => value),
  g: Uint8ClampedArray.from({ length: 256 }, (_, value) => value),
  b: Uint8ClampedArray.from({ length: 256 }, (_, value) => value),
};

/** Уровни, заданные ползунками теней и светов */
export function manualLevels(tone: PhotoTone): ToneLevels {
  return {
    black: clamp01(tone.shadows / 100),
    white: 1 - clamp01(tone.highlights / 100),
  };
}

/** Уровни, по которым собирается кадр: автоматические, если они включены и рассчитаны */
export function toneLevels(tone: PhotoTone, auto: ToneLevels | null): ToneLevels {
  return tone.auto && auto ? auto : manualLevels(tone);
}

/** Экспозиция −100…100 → во сколько раз светлее */
export function exposureFactor(exposure: number): number {
  return Math.pow(EXPOSURE_GAIN, exposure / 100);
}

function contrastFactor(contrast: number): number {
  const value = contrast / 100;
  // усиление контраста даём сильнее, чем ослабление: иначе оно почти незаметно
  return value >= 0 ? 1 + 1.2 * value : 1 + value;
}

/** Насыщенность: при −100 снимок чёрно-белый, при +100 цвет в 2.5 раза насыщеннее */
export function saturationFactor(saturation: number): number {
  const value = saturation / 100;
  return value >= 0 ? 1 + 1.5 * value : 1 + value;
}

function channelTable(tone: PhotoTone, levels: ToneLevels, shift: number): Uint8ClampedArray {
  const table = new Uint8ClampedArray(256);
  const gain = exposureFactor(tone.exposure);
  const contrast = contrastFactor(tone.contrast);
  const black = clamp01(levels.black) * 255;
  // белая точка не сходится с чёрной
  const white = Math.max(black + 0.1 * 255, clamp01(levels.white) * 255);
  const warmth = (tone.warmth / 100) * WARMTH_SHIFT * shift;
  for (let value = 0; value < 256; value += 1) {
    const exposed = value * gain;
    const leveled = ((exposed - black) / (white - black)) * 255;
    table[value] = (leveled - 128) * contrast + 128 + warmth;
  }
  return table;
}

/** Таблицы каналов: экспозиция → уровни → контраст → теплота. */
export function buildToneTables(tone: PhotoTone, levels: ToneLevels): ToneTables {
  return {
    r: channelTable(tone, levels, 1),
    g: channelTable(tone, levels, 0),
    b: channelTable(tone, levels, -1),
  };
}

/** Гистограмма яркости; bins — число столбцов (по умолчанию по одному на значение 0…255). */
export function luminanceHistogram(data: ArrayLike<number>, bins = 256): Uint32Array {
  const histogram = new Uint32Array(bins);
  const scale = bins / 256;
  for (let i = 0; i + 2 < data.length; i += 4) {
    const luma = LUMA_R * data[i] + LUMA_G * data[i + 1] + LUMA_B * data[i + 2];
    histogram[Math.min(bins - 1, Math.floor(luma * scale))] += 1;
  }
  return histogram;
}

/** Доля пикселей, которую «Авто» отсекает с каждого края диапазона */
export const AUTO_CLIP_RATIO = 0.003;
/** Диапазон уже этого «Авто» не растягивает — усилится только шум */
export const AUTO_MIN_RANGE = 0.12;

/**
 * Уровни по гистограмме: чёрная и белая точки — значения, за которыми остаётся
 * по 0.3% пикселей. Точки не выходят за пределы ручных ползунков,
 * а узкий диапазон не растягивается до конца.
 */
export function autoLevels(histogram: ArrayLike<number>): ToneLevels {
  const bins = histogram.length;
  let total = 0;
  for (let i = 0; i < bins; i += 1) total += histogram[i];
  if (total <= 0 || bins < 2) return { black: 0, white: 1 };
  const clip = total * AUTO_CLIP_RATIO;
  // первый столбец, где накопленная доля достигает порога
  let low = 0;
  let lowSum = 0;
  while (low < bins - 1 && lowSum + histogram[low] < clip) {
    lowSum += histogram[low];
    low += 1;
  }
  let high = bins - 1;
  let highSum = 0;
  while (high > 0 && highSum + histogram[high] < clip) {
    highSum += histogram[high];
    high -= 1;
  }
  const rawBlack = low / (bins - 1);
  const rawWhite = high / (bins - 1);
  if (rawWhite - rawBlack < AUTO_MIN_RANGE) return { black: 0, white: 1 };
  return {
    black: Math.min(LEVELS_RANGE, rawBlack),
    white: Math.max(1 - LEVELS_RANGE, rawWhite),
  };
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Яркость точки кадра с виньеткой (1 — без затемнения); x и y — доли ширины и высоты. */
export function vignetteWeight(x: number, y: number, amount: number): number {
  const dx = x * 2 - 1;
  const dy = y * 2 - 1;
  // 0 в центре кадра, 1 в углу
  const distance = Math.sqrt((dx * dx + dy * dy) / 2);
  return 1 - amount * smoothstep(VIGNETTE_START, 1, distance);
}

/** Квадрат расстояния до оси — в долях половины стороны, делённый на 2 */
function axisOffsets(length: number): Float32Array {
  const offsets = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const offset = length > 1 ? (2 * i) / (length - 1) - 1 : 0;
    offsets[i] = (offset * offset) / 2;
  }
  return offsets;
}

/** Применяет таблицы каналов прямо в пикселях и заполняет яркость каждого пикселя. */
function applyTables(data: Uint8ClampedArray, tables: ToneTables, luma: Float32Array): void {
  const { r, g, b } = tables;
  const pixelCount = data.length >> 2;
  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    const i = pixel << 2;
    const red = r[data[i]];
    const green = g[data[i + 1]];
    const blue = b[data[i + 2]];
    data[i] = red;
    data[i + 1] = green;
    data[i + 2] = blue;
    luma[pixel] = LUMA_R * red + LUMA_G * green + LUMA_B * blue;
  }
}

export interface TonePass {
  tone: PhotoTone;
  /** Автоматические уровни по снимку; без них действуют ползунки теней и светов */
  autoLevels: ToneLevels | null;
  /** Резкость и виньетка: 0…100 */
  sharpen: number;
  vignette: number;
}

/**
 * Насыщенность, детализация и виньетка — по пикселям после таблиц тона.
 * detail — прибавка резкости к яркости (null — резкости нет).
 */
function finishTone(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  tables: ToneTables,
  pass: TonePass,
  detail: Float32Array | null
): void {
  const { r, g, b } = tables;
  const saturation = saturationFactor(pass.tone.saturation);
  const vignette = clamp01(pass.vignette / 100);
  const columns = axisOffsets(width);
  const rows = axisOffsets(height);

  let pixel = 0;
  for (let y = 0; y < height; y += 1) {
    const rowOffset = rows[y];
    for (let x = 0; x < width; x += 1, pixel += 1) {
      const i = pixel << 2;
      let red = r[data[i]];
      let green = g[data[i + 1]];
      let blue = b[data[i + 2]];
      if (detail) {
        const add = detail[pixel];
        red += add;
        green += add;
        blue += add;
      }
      const luma = LUMA_R * red + LUMA_G * green + LUMA_B * blue;
      red = luma + (red - luma) * saturation;
      green = luma + (green - luma) * saturation;
      blue = luma + (blue - luma) * saturation;
      if (vignette > 0) {
        const weight =
          1 - vignette * smoothstep(VIGNETTE_START, 1, Math.sqrt(columns[x] + rowOffset));
        red *= weight;
        green *= weight;
        blue *= weight;
      }
      data[i] = red;
      data[i + 1] = green;
      data[i + 2] = blue;
    }
  }
}

/** Тон, резкость и виньетка — прямо в пикселях готового кадра (RGBA). */
export function processTone(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  pass: TonePass
): void {
  if (width <= 0 || height <= 0 || data.length < width * height * 4) return;
  const levels = toneLevels(pass.tone, pass.autoLevels);
  if (pass.sharpen <= 0) {
    finishTone(data, width, height, buildToneTables(pass.tone, levels), pass, null);
    return;
  }
  // резкости нужна яркость уже после тона: сначала применяем тон таблицами и запоминаем её
  const luma = new Float32Array(width * height);
  applyTables(data, buildToneTables(pass.tone, levels), luma);
  const detail = unsharpDetail(luma, width, height, pass.sharpen / 100);
  finishTone(data, width, height, IDENTITY, pass, detail);
}
