export type Rgb = [number, number, number];

const HEX_6_RE = /^#?([0-9a-f]{6})$/i;
const HEX_3_RE = /^#?([0-9a-f]{3})$/i;

/** '#f02' | '#f02d1f' → [240, 45, 31]; null — не цвет. */
export function parseHexColor(value: unknown): Rgb | null {
  if (typeof value !== 'string') return null;
  const str = value.trim();
  const full = HEX_6_RE.exec(str);
  if (full) {
    const n = Number.parseInt(full[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const short = HEX_3_RE.exec(str);
  if (short) {
    const [r, g, b] = short[1].split('').map((ch) => Number.parseInt(ch, 16) * 17);
    return [r, g, b];
  }
  return null;
}

export function rgbToHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
}

/** Приводит цвет к '#rrggbb'; что цветом не является — заменяет запасным. */
export function normalizeHexColor(value: unknown, fallback: string): string {
  const rgb = parseHexColor(value);
  return rgb ? rgbToHex(rgb) : normalizeHexColor(fallback, '#000000');
}

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Насыщенность 0..1 по HSV — по ней замена цвета выбирает стратегию. */
export function colorSaturation([r, g, b]: Rgb): number {
  const max = Math.max(r, g, b);
  if (max === 0) return 0;
  return (max - Math.min(r, g, b)) / max;
}

export function rgbToHsv([r, g, b]: Rgb): { h: number; s: number; v: number } {
  const rf = r / 255;
  const gf = g / 255;
  const bf = b / 255;
  const max = Math.max(rf, gf, bf);
  const min = Math.min(rf, gf, bf);
  const delta = max - min;
  const v = max;
  const s = max === 0 ? 0 : delta / max;
  if (delta === 0) return { h: 0, s, v };
  let h: number;
  if (max === rf) h = ((gf - bf) / delta) % 6;
  else if (max === gf) h = (bf - rf) / delta + 2;
  else h = (rf - gf) / delta + 4;
  h *= 60;
  return { h: h < 0 ? h + 360 : h, s, v };
}

export function hsvToRgb(h: number, s: number, v: number): Rgb {
  const chroma = v * s;
  const hh = (((h % 360) + 360) % 360) / 60;
  const x = chroma * (1 - Math.abs((hh % 2) - 1));
  let rf = 0;
  let gf = 0;
  let bf = 0;
  if (hh < 1) [rf, gf] = [chroma, x];
  else if (hh < 2) [rf, gf] = [x, chroma];
  else if (hh < 3) [gf, bf] = [chroma, x];
  else if (hh < 4) [gf, bf] = [x, chroma];
  else if (hh < 5) [rf, bf] = [x, chroma];
  else [rf, bf] = [chroma, x];
  const m = v - chroma;
  return [Math.round((rf + m) * 255), Math.round((gf + m) * 255), Math.round((bf + m) * 255)];
}
