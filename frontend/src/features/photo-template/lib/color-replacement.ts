import { type Rgb, clamp01, colorSaturation, parseHexColor, rgbToHsv } from './color-utils';
import type { ColorReplacementRule } from './photo-template.types';

/**
 * Замена «нейтрального» цвета (белый, серый, чёрный): пиксель раскладывается на долю исходного цвета
 * и остаток — как будто исходный цвет был «подложкой». Доля заменяется на новый цвет, остаток
 * сохраняется, поэтому сглаживание краёв текста и иконок не ломается.
 */
interface MatteSpec {
  mode: 'matte';
  from: Rgb;
  to: Rgb;
  /** Минимальная доля исходного цвета в пикселе, чтобы он попал под замену */
  minShare: number;
}

/**
 * Замена «цветного» цвета (фирменный красный и т.п.): пиксели близкого тона получают тон нового цвета,
 * насыщенность и яркость сохраняют своё отличие от исходного. Так заодно перекрашиваются все оттенки
 * фирменного цвета — логотип, иконки и линия могут чуть отличаться.
 */
interface HueSpec {
  mode: 'hue';
  fromH: number;
  fromS: number;
  fromV: number;
  toH: number;
  toS: number;
  toV: number;
  /** Насколько тон пикселя может отличаться от исходного, градусы */
  hueWindow: number;
}

export type CompiledColorReplacement = MatteSpec | HueSpec;

/** Насыщенность, ниже которой цвет считаем нейтральным и заменяем по доле, а не по тону. */
const NEUTRAL_SATURATION = 0.15;
/** Пиксели бледнее этого под замену по тону не попадают — как белый фон с шумом. */
const HUE_MIN_SATURATION = 0.04;
/**
 * Пиксель с долей исходного цвета выше этой считаем чистым — не делить на (1 − доля):
 * так почти белый фон с шумом (255,255,252) уходит ровно в новый цвет, а не в «новый + тёмная пыль».
 * Максимальный minShare = 0.98, поэтому на blend-пиксели порог не влияет.
 */
const MATTE_PURE_SHARE = 0.98;

/** Правило, которое реально меняет картинку: включено и цвета различаются. */
export function isEffectiveColorRule(rule: ColorReplacementRule): boolean {
  if (!rule.enabled) return false;
  const from = parseHexColor(rule.from);
  const to = parseHexColor(rule.to);
  return from != null && to != null && from.join() !== to.join();
}

export function compileColorReplacements(
  rules: ColorReplacementRule[]
): CompiledColorReplacement[] {
  const specs: CompiledColorReplacement[] = [];
  for (const rule of rules) {
    if (!rule.enabled) continue;
    const from = parseHexColor(rule.from);
    const to = parseHexColor(rule.to);
    if (!from || !to) continue;
    if (from.join() === to.join()) continue;

    const tolerance = Math.min(100, Math.max(0, rule.tolerance));
    if (colorSaturation(from) < NEUTRAL_SATURATION) {
      specs.push({ mode: 'matte', from, to, minShare: Math.min(0.98, 1 - tolerance / 100) });
    } else {
      const f = rgbToHsv(from);
      const t = rgbToHsv(to);
      specs.push({
        mode: 'hue',
        fromH: f.h,
        fromS: f.s,
        fromV: f.v,
        toH: t.h,
        toS: t.s,
        toV: t.v,
        // допуск 50 → ±20°: хватает для оттенков одного фирменного цвета, оранжевый и розовый не задевает
        hueWindow: 0.4 * tolerance,
      });
    }
  }
  return specs;
}

/** Применяет замены к RGBA-данным in place (альфу не трогает) и возвращает число изменённых пикселей. */
export function applyColorReplacements(
  data: Uint8ClampedArray,
  specs: CompiledColorReplacement[]
): number {
  if (specs.length === 0) return 0;

  let changed = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const r0 = data[i];
    const g0 = data[i + 1];
    const b0 = data[i + 2];
    let r = r0;
    let g = g0;
    let b = b0;

    for (const spec of specs) {
      if (spec.mode === 'matte') {
        const [fr, fg, fb] = spec.from;
        let share = 1;
        if (fr > 0) share = Math.min(share, r / fr);
        if (fr < 255) share = Math.min(share, (255 - r) / (255 - fr));
        if (fg > 0) share = Math.min(share, g / fg);
        if (fg < 255) share = Math.min(share, (255 - g) / (255 - fg));
        if (fb > 0) share = Math.min(share, b / fb);
        if (fb < 255) share = Math.min(share, (255 - b) / (255 - fb));
        if (share < spec.minShare) continue;

        if (share >= MATTE_PURE_SHARE) {
          r = spec.to[0];
          g = spec.to[1];
          b = spec.to[2];
        } else {
          const rest = 1 - share;
          r = Math.round(share * spec.to[0] + rest * clamp255((r - share * fr) / rest));
          g = Math.round(share * spec.to[1] + rest * clamp255((g - share * fg) / rest));
          b = Math.round(share * spec.to[2] + rest * clamp255((b - share * fb) / rest));
        }
        continue;
      }

      // HSV без аллокаций: для мегапиксельного макета это горячий цикл
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const delta = max - min;
      const sat = max === 0 ? 0 : delta / max;
      if (sat < HUE_MIN_SATURATION) continue;
      const value = max / 255;
      let hue: number;
      if (max === r) hue = ((g - b) / delta) % 6;
      else if (max === g) hue = (b - r) / delta + 2;
      else hue = (r - g) / delta + 4;
      hue *= 60;
      if (hue < 0) hue += 360;

      let hueDiff = hue - spec.fromH;
      if (hueDiff > 180) hueDiff -= 360;
      else if (hueDiff < -180) hueDiff += 360;
      if (Math.abs(hueDiff) > spec.hueWindow) continue;

      const nextHue = spec.toH + hueDiff;
      const nextSat = clamp01(spec.toS + (sat - spec.fromS));
      const nextValue = clamp01(spec.toV + (value - spec.fromV));

      const chroma = nextValue * nextSat;
      const sector = (((nextHue % 360) + 360) % 360) / 60;
      const x = chroma * (1 - Math.abs((sector % 2) - 1));
      let rr = 0;
      let gg = 0;
      let bb = 0;
      if (sector < 1) [rr, gg] = [chroma, x];
      else if (sector < 2) [rr, gg] = [x, chroma];
      else if (sector < 3) [gg, bb] = [chroma, x];
      else if (sector < 4) [gg, bb] = [x, chroma];
      else if (sector < 5) [rr, bb] = [x, chroma];
      else [rr, bb] = [chroma, x];
      const m = (nextValue - chroma) * 255;
      r = Math.round(rr * 255 + m);
      g = Math.round(gg * 255 + m);
      b = Math.round(bb * 255 + m);
    }

    if (r !== r0 || g !== g0 || b !== b0) {
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      changed += 1;
    }
  }
  return changed;
}

function clamp255(value: number): number {
  return Math.min(255, Math.max(0, value));
}
