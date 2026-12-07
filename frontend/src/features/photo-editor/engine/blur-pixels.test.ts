import { boxBlurRgb } from './blur-pixels';

/** RGBA-кадр из яркостей: прозрачность 255 */
function grayFrame(
  width: number,
  height: number,
  luma: (x: number, y: number) => number
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const value = luma(x, y);
      const i = (y * width + x) * 4;
      data[i] = value;
      data[i + 1] = value;
      data[i + 2] = value;
      data[i + 3] = 255;
    }
  }
  return data;
}

const red = (data: Uint8ClampedArray, width: number, x: number, y: number): number =>
  data[(y * width + x) * 4];

describe('boxBlurRgb', () => {
  it('ровный цвет не меняется', () => {
    const data = grayFrame(9, 7, () => 120);
    boxBlurRgb(data, 9, 7, 2);
    for (let i = 0; i < data.length; i += 4) {
      expect(data[i]).toBe(120);
      expect(data[i + 1]).toBe(120);
      expect(data[i + 2]).toBe(120);
    }
  });

  it('все каналы одинаковы — размытие серое, без цветных каем', () => {
    const data = grayFrame(12, 12, (x) => (x < 6 ? 40 : 220));
    boxBlurRgb(data, 12, 12, 2);
    for (let i = 0; i < data.length; i += 4) {
      expect(data[i]).toBe(data[i + 1]);
      expect(data[i + 1]).toBe(data[i + 2]);
    }
  });

  it('граница темного и светлого становится плавной и остаётся на месте', () => {
    const width = 16;
    const data = grayFrame(width, 4, (x) => (x < 8 ? 0 : 200));
    boxBlurRgb(data, width, 4, 2, 1);
    const middle = red(data, width, 8, 1) + red(data, width, 7, 1);
    // ступенька симметрична: до границы чуть светлее, после — чуть темнее
    expect(red(data, width, 7, 1)).toBeGreaterThan(0);
    expect(red(data, width, 8, 1)).toBeLessThan(200);
    expect(middle).toBeCloseTo(200, 0);
    expect(red(data, width, 0, 1)).toBe(0);
    expect(red(data, width, 15, 1)).toBe(200);
  });

  it('сильно размытая ступенька почти исчезает', () => {
    const width = 16;
    const data = grayFrame(width, 1, (x) => (x < 8 ? 0 : 200));
    boxBlurRgb(data, width, 1, 3, 3);
    expect(red(data, width, 8, 0)).toBeLessThan(130);
    expect(red(data, width, 7, 0)).toBeGreaterThan(70);
  });

  it('прозрачность не трогается', () => {
    const data = grayFrame(4, 4, () => 90);
    data[3] = 0;
    boxBlurRgb(data, 4, 4, 1);
    expect(data[3]).toBe(0);
    expect(data[7]).toBe(255);
  });

  it('нулевый радиус и неверные размеры ничего не делают', () => {
    const data = grayFrame(4, 4, (x) => x * 40);
    const before = data.slice();
    boxBlurRgb(data, 4, 4, 0);
    expect(Array.from(data)).toEqual(Array.from(before));
    expect(() => boxBlurRgb(new Uint8ClampedArray(4), 4, 4, 1)).not.toThrow();
    expect(() => boxBlurRgb(data, 0, 0, 1)).not.toThrow();
  });
});
