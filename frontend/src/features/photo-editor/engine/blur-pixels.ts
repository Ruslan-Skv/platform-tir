/**
 * Размытие по трём проходам «ящика» — приближение гауссова, на месте.
 * Запасной путь для браузеров без ctx.filter: прозрачность не трогает.
 */
export function boxBlurRgb(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
  passes = 3
): void {
  if (width <= 0 || height <= 0 || radius <= 0 || data.length < width * height * 4) return;
  const pixels = width * height;
  // каналы лежат подряд: R, G, B — так оба прохода читают память без перескоков
  const source = new Float32Array(pixels * 3);
  const target = new Float32Array(pixels * 3);
  for (let pixel = 0; pixel < pixels; pixel += 1) {
    source[pixel] = data[pixel * 4];
    source[pixels + pixel] = data[pixel * 4 + 1];
    source[pixels * 2 + pixel] = data[pixel * 4 + 2];
  }
  const window = radius * 2 + 1;
  for (let pass = 0; pass < passes; pass += 1) {
    // по строкам
    for (let channel = 0; channel < 3; channel += 1) {
      const offset = channel * pixels;
      for (let y = 0; y < height; y += 1) {
        const row = offset + y * width;
        let sum = 0;
        for (let k = -radius; k <= radius; k += 1) {
          sum += source[row + Math.min(width - 1, Math.max(0, k))];
        }
        for (let x = 0; x < width; x += 1) {
          target[row + x] = sum / window;
          sum -= source[row + Math.max(0, x - radius)];
          sum += source[row + Math.min(width - 1, x + radius + 1)];
        }
      }
    }
    // по столбцам
    for (let channel = 0; channel < 3; channel += 1) {
      const offset = channel * pixels;
      for (let x = 0; x < width; x += 1) {
        let sum = 0;
        for (let k = -radius; k <= radius; k += 1) {
          sum += target[offset + Math.min(height - 1, Math.max(0, k)) * width + x];
        }
        for (let y = 0; y < height; y += 1) {
          source[offset + y * width + x] = sum / window;
          sum -= target[offset + Math.max(0, y - radius) * width + x];
          sum += target[offset + Math.min(height - 1, y + radius + 1) * width + x];
        }
      }
    }
  }
  for (let pixel = 0; pixel < pixels; pixel += 1) {
    data[pixel * 4] = source[pixel];
    data[pixel * 4 + 1] = source[pixels + pixel];
    data[pixel * 4 + 2] = source[pixels * 2 + pixel];
  }
}
