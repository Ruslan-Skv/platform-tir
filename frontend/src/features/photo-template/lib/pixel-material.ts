/** Материал пикселя: цвет и прозрачность, которыми закрашивается место под зоной или слоем. */
export interface ZoneCoverMaterial {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface PixelSize {
  width: number;
  height: number;
}

export interface MaterialRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Материал, которого в прямоугольнике больше всего, — среднее по самой частой ячейке.
 * Ячейки шириной 16 уровней: шум экспорта (альфа 168–175 у шапки) не дробит один материал
 * на десятки «разных», а среднее внутри ячейки даёт представительное значение.
 */
export function pickZoneCoverMaterial(
  data: Uint8ClampedArray,
  size: PixelSize,
  rect: MaterialRect
): ZoneCoverMaterial {
  // ячейка → [пикселей, сумма r, сумма g, сумма b, сумма альфы]
  const bins = new Map<number, number[]>();
  for (let y = rect.y; y < rect.y + rect.height; y += 1) {
    for (let x = rect.x; x < rect.x + rect.width; x += 1) {
      const i = (y * size.width + x) * 4;
      const key =
        ((data[i] >> 4) << 12) |
        ((data[i + 1] >> 4) << 8) |
        ((data[i + 2] >> 4) << 4) |
        (data[i + 3] >> 4);
      const bin = bins.get(key);
      if (bin) {
        bin[0] += 1;
        bin[1] += data[i];
        bin[2] += data[i + 1];
        bin[3] += data[i + 2];
        bin[4] += data[i + 3];
      } else {
        bins.set(key, [1, data[i], data[i + 1], data[i + 2], data[i + 3]]);
      }
    }
  }
  let best: number[] | null = null;
  for (const bin of bins.values()) {
    if (!best || bin[0] > best[0]) best = bin;
  }
  if (!best) return { r: 0, g: 0, b: 0, a: 0 };
  return {
    r: Math.round(best[1] / best[0]),
    g: Math.round(best[2] / best[0]),
    b: Math.round(best[3] / best[0]),
    a: Math.round(best[4] / best[0]),
  };
}
