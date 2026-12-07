/** Размытие нерезкого маскирования: сигма и радиус в пикселях кадра */
export const SHARPEN_SIGMA = 1;
export const SHARPEN_RADIUS = 2;

/** Нормированное ядро гауссова размытия */
export function gaussianKernel(sigma: number, radius: number): Float64Array {
  const kernel = new Float64Array(radius * 2 + 1);
  let sum = 0;
  for (let i = 0; i < kernel.length; i += 1) {
    const offset = i - radius;
    const value = Math.exp(-(offset * offset) / (2 * sigma * sigma));
    kernel[i] = value;
    sum += value;
  }
  for (let i = 0; i < kernel.length; i += 1) kernel[i] /= sum;
  return kernel;
}

/**
 * Детали, которые добавляет резкость: разница между снимком и его размытой копией,
 * умноженная на силу. Работает по яркости — цветные каймы у контуров не появляются.
 */
export function unsharpDetail(
  luma: Float32Array,
  width: number,
  height: number,
  amount: number
): Float32Array {
  const detail = new Float32Array(luma.length);
  if (width <= 0 || height <= 0 || luma.length < width * height) return detail;
  const kernel = gaussianKernel(SHARPEN_SIGMA, SHARPEN_RADIUS);
  const radius = SHARPEN_RADIUS;
  const horizontal = new Float32Array(luma.length);
  const blurred = new Float32Array(luma.length);

  // два прохода — по строкам и по столбцам; за краем берём крайний пиксель
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      for (let tap = -radius; tap <= radius; tap += 1) {
        const column = x + tap;
        sum += kernel[tap + radius] * luma[row + Math.min(width - 1, Math.max(0, column))];
      }
      horizontal[row + x] = sum;
    }
  }
  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < height; y += 1) {
      let sum = 0;
      for (let tap = -radius; tap <= radius; tap += 1) {
        const line = y + tap;
        sum +=
          kernel[tap + radius] * horizontal[Math.min(height - 1, Math.max(0, line)) * width + x];
      }
      blurred[y * width + x] = sum;
    }
  }

  for (let i = 0; i < luma.length; i += 1) detail[i] = amount * (luma[i] - blurred[i]);
  return detail;
}
