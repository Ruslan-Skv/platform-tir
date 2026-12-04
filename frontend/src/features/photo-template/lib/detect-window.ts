import type { TemplateRect } from './photo-template.types';

export interface DetectWindowOptions {
  /** Альфа ниже этой считается прозрачной */
  alphaThreshold?: number;
  /** Какая доля пикселей строки/столбца должна быть прозрачной */
  minFill?: number;
  /** Окно меньше этой доли площади макета не считаем окном под фото */
  minAreaShare?: number;
}

/**
 * Ищет в PNG-макете прямоугольник прозрачного окна под фото: самая длинная полоса строк,
 * в основном прозрачных, и в ней — самая длинная полоса столбцов.
 * Отдельные прозрачные пиксели и мелкий мусор внутри окна не мешают.
 * null — прозрачного окна нет (макет непрозрачный), прямоугольник придётся задать вручную.
 */
export function detectTransparentWindow(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options: DetectWindowOptions = {}
): TemplateRect | null {
  const alphaThreshold = options.alphaThreshold ?? 16;
  const minFill = options.minFill ?? 0.6;
  const minAreaShare = options.minAreaShare ?? 0.1;
  if (width <= 0 || height <= 0 || data.length < width * height * 4) return null;

  const rowTransparent = new Uint32Array(height);
  const columnTransparent = new Uint32Array(width);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * width;
    for (let x = 0; x < width; x += 1) {
      if (data[(rowStart + x) * 4 + 3] < alphaThreshold) {
        rowTransparent[y] += 1;
        columnTransparent[x] += 1;
      }
    }
  }

  const rows = longestRun(height, (y) => rowTransparent[y] >= minFill * width);
  if (!rows) return null;
  const rowCount = rows[1] - rows[0] + 1;

  const columns = longestRun(width, (x) => columnTransparent[x] >= minFill * rowCount);
  if (!columns) return null;

  const rect: TemplateRect = {
    x: columns[0],
    y: rows[0],
    width: columns[1] - columns[0] + 1,
    height: rowCount,
  };
  if (rect.width * rect.height < minAreaShare * width * height) return null;
  return rect;
}

/** Самая длинная непрерывная полоса индексов, для которых predicate истинен. */
function longestRun(
  length: number,
  predicate: (index: number) => boolean
): [number, number] | null {
  let best: [number, number] | null = null;
  let bestLength = 0;
  let start = -1;
  for (let i = 0; i <= length; i += 1) {
    if (i < length && predicate(i)) {
      if (start < 0) start = i;
      continue;
    }
    if (start >= 0) {
      const runLength = i - start;
      if (runLength > bestLength) {
        best = [start, i - 1];
        bestLength = runLength;
      }
      start = -1;
    }
  }
  return best;
}
