import { DEFAULT_TONE } from '../model/photo-edit.defaults';
import type { PhotoTone } from '../model/photo-edit.types';
import { gaussianKernel, unsharpDetail } from './sharpen';
import {
  AUTO_CLIP_RATIO,
  type ToneLevels,
  autoLevels,
  buildToneTables,
  exposureFactor,
  luminanceHistogram,
  manualLevels,
  processTone,
  saturationFactor,
  vignetteWeight,
} from './tone';

const tone = (patch: Partial<PhotoTone>): PhotoTone => ({ ...DEFAULT_TONE, ...patch });

/** RGBA-кадр, каждый пиксель — один цвет */
function solid(
  width: number,
  height: number,
  [r, g, b]: [number, number, number]
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = 255;
  }
  return data;
}

const levels = (black: number, white: number): ToneLevels => ({ black, white });

describe('buildToneTables', () => {
  it('без правок таблицы тождественны — снимок не меняется', () => {
    const tables = buildToneTables(DEFAULT_TONE, manualLevels(DEFAULT_TONE));
    for (let value = 0; value < 256; value += 1) {
      expect(tables.r[value]).toBe(value);
      expect(tables.g[value]).toBe(value);
      expect(tables.b[value]).toBe(value);
    }
  });

  it('таблицы монотонны: порядок яркости не нарушается ни одной правкой', () => {
    const tables = buildToneTables(
      tone({ exposure: 20, contrast: 45, warmth: 30, shadows: 5, highlights: 8 }),
      manualLevels(tone({ shadows: 5, highlights: 8 }))
    );
    for (const channel of [tables.r, tables.g, tables.b]) {
      for (let value = 1; value < 256; value += 1) {
        expect(channel[value]).toBeGreaterThanOrEqual(channel[value - 1]);
      }
    }
  });

  it('положительная экспозиция осветляет, отрицательная затемняет', () => {
    const base = buildToneTables(DEFAULT_TONE, levels(0, 1)).r;
    const up = buildToneTables(tone({ exposure: 100 }), levels(0, 1)).r;
    const down = buildToneTables(tone({ exposure: -100 }), levels(0, 1)).r;
    expect(up[100]).toBeGreaterThan(base[100]);
    expect(down[100]).toBeLessThan(base[100]);
    expect(down[100]).toBe(Math.round(100 / exposureFactor(100)));
    expect(exposureFactor(100)).toBeCloseTo(2.8, 6);
    expect(exposureFactor(0)).toBe(1);
  });

  it('уровни: чёрная точка уводит тени в чёрный, растягивая середину', () => {
    const table = buildToneTables(tone({ shadows: 10 }), manualLevels(tone({ shadows: 10 }))).r;
    expect(table[25]).toBe(0);
    expect(table[128]).toBe(Math.round(((128 - 25.5) / 229.5) * 255));
    expect(table[255]).toBe(255);
  });

  it('уровни: белая точка вытягивает света в белый', () => {
    const table = buildToneTables(
      tone({ highlights: 20 }),
      manualLevels(tone({ highlights: 20 }))
    ).r;
    expect(table[204]).toBe(255);
    expect(table[0]).toBe(0);
  });

  it('уровни не выходят за пределы ползунков и не схлопываются', () => {
    const narrow = buildToneTables(tone({ shadows: 25, highlights: 25 }), levels(0.9, 0.1));
    for (let value = 0; value < 256; value += 1) {
      expect(narrow.r[value]).toBeGreaterThanOrEqual(0);
      expect(narrow.r[value]).toBeLessThanOrEqual(255);
    }
  });

  it('контраст усиливает разницу от середины, отрицательный — сглаживает', () => {
    const strong = buildToneTables(tone({ contrast: 50 }), levels(0, 1)).r;
    expect(strong[100]).toBe(Math.round((100 - 128) * 1.6 + 128));
    expect(strong[200]).toBe(Math.round((200 - 128) * 1.6 + 128));
    const soft = buildToneTables(tone({ contrast: -50 }), levels(0, 1)).r;
    expect(soft[100]).toBe(Math.round((100 - 128) * 0.5 + 128));
  });

  it('теплота прибавляет красному и убавляет синему, зелёный не трогает', () => {
    const warm = buildToneTables(tone({ warmth: 100 }), levels(0, 1));
    expect(warm.r[100]).toBe(122);
    expect(warm.g[100]).toBe(100);
    expect(warm.b[100]).toBe(78);
    const cold = buildToneTables(tone({ warmth: -100 }), levels(0, 1));
    expect(cold.r[100]).toBe(78);
    expect(cold.b[100]).toBe(122);
  });

  it('насыщенность: −100 — чёрно-белое, 0 — как есть', () => {
    expect(saturationFactor(-100)).toBe(0);
    expect(saturationFactor(0)).toBe(1);
    expect(saturationFactor(100)).toBe(2.5);
  });
});

describe('manualLevels', () => {
  it('ползунки теней и светов — доли диапазона', () => {
    expect(manualLevels(tone({ shadows: 10, highlights: 20 }))).toEqual({ black: 0.1, white: 0.8 });
    expect(manualLevels(DEFAULT_TONE)).toEqual({ black: 0, white: 1 });
  });
});

describe('luminanceHistogram', () => {
  it('считает пиксели по яркости, прозрачность не учитывается', () => {
    const data = new Uint8ClampedArray([
      0, 0, 0, 255, 255, 255, 255, 0, 255, 255, 255, 255, 255, 0, 0, 128,
    ]);
    const histogram = luminanceHistogram(data);
    expect(histogram.length).toBe(256);
    expect(histogram[0]).toBe(1);
    expect(histogram[255]).toBe(2);
    // 0.299 × 255 = 76.2
    expect(histogram[76]).toBe(1);
  });

  it('можно собрать меньше столбцов', () => {
    const histogram = luminanceHistogram(solid(2, 1, [255, 255, 255]), 16);
    expect(histogram[15]).toBe(2);
  });
});

describe('autoLevels', () => {
  it('чёрная и белая точки — там, где остаётся по 0.3% пикселей', () => {
    const histogram = new Uint32Array(256);
    for (let i = 0; i < 1000; i += 1) {
      histogram[50] += 1;
      histogram[200] += 1;
    }
    const auto = autoLevels(histogram);
    expect(auto.black).toBeCloseTo(50 / 255, 6);
    expect(auto.white).toBeCloseTo(200 / 255, 6);
  });

  it('редкие пересветы и провалы не сдвигают точки: 0.3% с краёв отсекается', () => {
    const histogram = new Uint32Array(256);
    histogram[0] = 1;
    histogram[255] = 1;
    for (let i = 60; i <= 200; i += 1) histogram[i] = 100;
    const auto = autoLevels(histogram);
    expect(AUTO_CLIP_RATIO).toBe(0.003);
    expect(auto.black).toBeCloseTo(60 / 255, 6);
    expect(auto.white).toBeCloseTo(200 / 255, 6);
  });

  it('точки не выходят за пределы ручных ползунков', () => {
    const histogram = new Uint32Array(256);
    histogram[100] = 500;
    histogram[150] = 500;
    const auto = autoLevels(histogram);
    expect(auto.black).toBe(0.25);
    expect(auto.white).toBe(0.75);
  });

  it('узкий диапазон не растягивается до конца — иначе усилится шум', () => {
    const histogram = new Uint32Array(256);
    histogram[100] = 500;
    histogram[112] = 500;
    expect(autoLevels(histogram)).toEqual({ black: 0, white: 1 });
  });

  it('пустая гистограмма даёт нейтральные уровни', () => {
    expect(autoLevels(new Uint32Array(256))).toEqual({ black: 0, white: 1 });
    expect(autoLevels(new Uint32Array(0))).toEqual({ black: 0, white: 1 });
  });
});

describe('vignetteWeight', () => {
  it('центр без затемнения, углы — на всю силу', () => {
    expect(vignetteWeight(0.5, 0.5, 1)).toBe(1);
    expect(vignetteWeight(0, 0, 1)).toBeCloseTo(0, 6);
    expect(vignetteWeight(1, 1, 0.5)).toBeCloseTo(0.5, 6);
  });

  it('середина стороны темнеет меньше, чем угол', () => {
    expect(vignetteWeight(0, 0.5, 1)).toBeGreaterThan(0);
    expect(vignetteWeight(0, 0.5, 1)).toBeLessThan(1);
  });
});

describe('processTone', () => {
  const pass = { tone: DEFAULT_TONE, autoLevels: null, sharpen: 0, vignette: 0 };

  it('без правок пиксели не меняются ни на единицу', () => {
    const data = new Uint8ClampedArray([12, 200, 37, 255, 250, 3, 128, 255, 77, 77, 77, 255]);
    const before = data.slice();
    processTone(data, 3, 1, pass);
    expect(Array.from(data)).toEqual(Array.from(before));
  });

  it('чёрно-белое: все каналы равны яркости', () => {
    const data = solid(2, 2, [200, 40, 90]);
    processTone(data, 2, 2, { ...pass, tone: tone({ saturation: -100 }) });
    const luma = Math.round(0.299 * 200 + 0.587 * 40 + 0.114 * 90);
    for (let i = 0; i < data.length; i += 4) {
      expect(data[i]).toBe(luma);
      expect(data[i + 1]).toBe(luma);
      expect(data[i + 2]).toBe(luma);
    }
  });

  it('насыщенность усиливает цвет, сохраняя яркость', () => {
    const data = solid(1, 1, [120, 100, 100]);
    processTone(data, 1, 1, { ...pass, tone: tone({ saturation: 50 }) });
    const luma = 0.299 * 120 + 0.587 * 100 + 0.114 * 100;
    expect(data[0]).toBe(Math.round(luma + (120 - luma) * 1.75));
    expect(data[1]).toBe(Math.round(luma + (100 - luma) * 1.75));
    expect(0.299 * data[0] + 0.587 * data[1] + 0.114 * data[2]).toBeCloseTo(luma, 0);
  });

  it('виньетка затемняет углы и не трогает центр', () => {
    const data = solid(3, 3, [200, 200, 200]);
    processTone(data, 3, 3, { ...pass, vignette: 100 });
    const at = (x: number, y: number): number => data[(y * 3 + x) * 4];
    expect(at(1, 1)).toBe(200);
    expect(at(0, 0)).toBe(0);
    expect(at(2, 0)).toBe(0);
  });

  it('автоматические уровни применяются, только когда они включены', () => {
    const data = solid(2, 1, [100, 100, 100]);
    // чёрная точка 20%, белая 80%: середина диапазона растягивается
    const auto = levels(0.2, 0.8);
    processTone(data, 2, 1, { ...pass, tone: tone({ auto: true }), autoLevels: auto });
    expect(data[0]).toBe(Math.round(((100 - 51) / 153) * 255));
    const manual = solid(2, 1, [100, 100, 100]);
    processTone(manual, 2, 1, { ...pass, tone: tone({ auto: false }), autoLevels: auto });
    expect(manual[0]).toBe(100);
  });

  it('резкость не меняет ровный снимок', () => {
    const data = solid(8, 8, [120, 80, 60]);
    const before = data.slice();
    processTone(data, 8, 8, { ...pass, sharpen: 100 });
    expect(Array.from(data)).toEqual(Array.from(before));
  });

  it('резкость подчёркивает контраст: светлее у тёмного края, темнее у светлого', () => {
    const data = new Uint8ClampedArray(16 * 4 * 4);
    for (let y = 0; y < 4; y += 1) {
      for (let x = 0; x < 16; x += 1) {
        const value = x < 8 ? 100 : 200;
        const i = (y * 16 + x) * 4;
        data[i] = value;
        data[i + 1] = value;
        data[i + 2] = value;
        data[i + 3] = 255;
      }
    }
    processTone(data, 16, 4, { ...pass, sharpen: 100 });
    const at = (x: number): number => data[x * 4];
    // край — между 7-м и 8-м столбцом
    expect(at(7)).toBeLessThan(100);
    expect(at(8)).toBeGreaterThan(200);
    expect(at(0)).toBe(100);
    expect(at(15)).toBe(200);
  });

  it('пустой кадр и неверные размеры не падают', () => {
    expect(() => processTone(new Uint8ClampedArray(0), 0, 0, pass)).not.toThrow();
    expect(() => processTone(new Uint8ClampedArray(4), 2, 2, pass)).not.toThrow();
  });
});

describe('unsharpDetail', () => {
  it('ядро гаусса суммируется в единицу и симметрично', () => {
    const kernel = gaussianKernel(1, 2);
    expect(kernel.length).toBe(5);
    let sum = 0;
    for (const value of kernel) sum += value;
    expect(sum).toBeCloseTo(1, 12);
    expect(kernel[0]).toBe(kernel[4]);
    expect(kernel[1]).toBe(kernel[3]);
  });

  it('на ровной яркости деталей нет', () => {
    const detail = unsharpDetail(new Float32Array(12).fill(80), 4, 3, 1);
    expect(Array.from(detail).every((value) => Math.abs(value) < 1e-5)).toBe(true);
  });

  it('сила 0 даёт нулевую прибавку, сила 2 — вдвое больше силы 1', () => {
    const luma = Float32Array.from([0, 0, 0, 0, 200, 200, 200, 200, 0, 0, 0, 0]);
    const none = unsharpDetail(luma, 4, 3, 0);
    const single = unsharpDetail(luma, 4, 3, 1);
    const double = unsharpDetail(luma, 4, 3, 2);
    expect(Array.from(none).every((value) => value === 0)).toBe(true);
    expect(double[5]).toBeCloseTo(single[5] * 2, 5);
  });
});
