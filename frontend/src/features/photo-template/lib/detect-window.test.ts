import { detectTransparentWindow } from './detect-window';

function makeImage(
  width: number,
  height: number,
  isTransparent: (x: number, y: number) => boolean
) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 252;
      // альфа 171 — как у шапки и подвала макета ПСК; окно — 0
      data[i + 3] = isTransparent(x, y) ? 0 : 171;
    }
  }
  return data;
}

describe('detectTransparentWindow', () => {
  it('находит окно на всю ширину между шапкой и подвалом', () => {
    const width = 20;
    const height = 30;
    const data = makeImage(width, height, (_x, y) => y >= 5 && y <= 24);

    expect(detectTransparentWindow(data, width, height)).toEqual({
      x: 0,
      y: 5,
      width: 20,
      height: 20,
    });
  });

  it('игнорирует мелкий мусор внутри окна', () => {
    const width = 20;
    const height = 30;
    const data = makeImage(width, height, (x, y) => y >= 5 && y <= 24 && !(x === 2 && y === 6));

    expect(detectTransparentWindow(data, width, height)).toEqual({
      x: 0,
      y: 5,
      width: 20,
      height: 20,
    });
  });

  it('находит окно, не доходящее до краёв', () => {
    const width = 20;
    const height = 30;
    const data = makeImage(width, height, (x, y) => x >= 4 && x <= 15 && y >= 5 && y <= 24);

    expect(detectTransparentWindow(data, width, height)).toEqual({
      x: 4,
      y: 5,
      width: 12,
      height: 20,
    });
  });

  it('берёт самую большую из нескольких прозрачных областей', () => {
    const width = 20;
    const height = 40;
    const data = makeImage(width, height, (_x, y) => y <= 1 || (y >= 10 && y <= 29));

    expect(detectTransparentWindow(data, width, height)).toEqual({
      x: 0,
      y: 10,
      width: 20,
      height: 20,
    });
  });

  it('непрозрачный макет — null', () => {
    const data = makeImage(20, 30, () => false);

    expect(detectTransparentWindow(data, 20, 30)).toBeNull();
  });

  it('слишком маленькая прозрачная область окном не считается', () => {
    const data = makeImage(20, 30, (x, y) => x < 4 && y < 4);

    expect(detectTransparentWindow(data, 20, 30)).toBeNull();
  });
});
