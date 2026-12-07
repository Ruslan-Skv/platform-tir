import { clamp01, parseHexColor, rgbToHex } from '../lib/color-utils';

export interface ShadowColor {
  /** '#rrggbb' */
  color: string;
  /** 0..1 */
  alpha: number;
}

const COMMA_RE = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/i;
const SLASH_RE = /^rgba?\(\s*(\d+)\s+(\d+)\s+(\d+)\s*(?:\/\s*([\d.]+)\s*)?\)$/i;

/** Цвет тени хранится строкой rgba() — разбираем его на цвет и прозрачность для полей редактора. */
export function parseShadowColor(value: string): ShadowColor {
  const match = COMMA_RE.exec(value.trim()) ?? SLASH_RE.exec(value.trim());
  if (!match) return { color: '#000000', alpha: 0.35 };
  return {
    color: rgbToHex([Number(match[1]), Number(match[2]), Number(match[3])]),
    alpha: match[4] !== undefined ? clamp01(Number(match[4])) : 1,
  };
}

export function toShadowColor(color: string, alpha: number): string {
  const rgb = parseHexColor(color) ?? [0, 0, 0];
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${clamp01(alpha).toFixed(2)})`;
}
