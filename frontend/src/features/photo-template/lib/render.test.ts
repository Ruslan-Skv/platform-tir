import { createPskPresetConfig } from './photo-template-psk-preset';
import { photoArea, pickZoneCoverMaterial } from './render';

/** RGBA-буфер, заполненный одним материалом. */
function filled(
  size: { width: number; height: number },
  [r, g, b, a]: [number, number, number, number]
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(size.width * size.height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = a;
  }
  return data;
}

describe('photoArea', () => {
  it('снимок занимает весь кадр макета, а не только прозрачное окно', () => {
    const config = createPskPresetConfig();

    expect(photoArea(config)).toEqual({ x: 0, y: 0, width: 3024, height: 4032 });
  });
});

describe('pickZoneCoverMaterial', () => {
  const size = { width: 4, height: 4 };
  const all = { x: 0, y: 0, width: 4, height: 4 };

  it('на однотонном участке возвращает его цвет и прозрачность', () => {
    // белый с альфой 171 — матовая шапка макета ПСК
    expect(pickZoneCoverMaterial(filled(size, [255, 255, 255, 171]), size, all)).toEqual({
      r: 255,
      g: 255,
      b: 255,
      a: 171,
    });
  });

  it('берёт самый частый материал, а не среднее: текст в шапке не сдвигает подложку', () => {
    const data = filled(size, [255, 255, 255, 171]);
    // три «буквы» — чёрный с альфой 245
    for (const i of [0, 9, 14]) {
      data[i * 4] = 0;
      data[i * 4 + 1] = 0;
      data[i * 4 + 2] = 0;
      data[i * 4 + 3] = 245;
    }

    expect(pickZoneCoverMaterial(data, size, all)).toEqual({ r: 255, g: 255, b: 255, a: 171 });
  });

  it('шум экспорта в пределах одной ячейки усредняется, а не побеждает по одному из значений', () => {
    const data = new Uint8ClampedArray(4 * 4 * 4);
    // альфа скачет 168–175, цвет 250–255 — всё это один материал
    [168, 171, 174, 175].forEach((a, i) => {
      for (let x = 0; x < 4; x += 1) {
        const p = (i * 4 + x) * 4;
        data[p] = 250 + x;
        data[p + 1] = 250 + x;
        data[p + 2] = 250 + x;
        data[p + 3] = a;
      }
    });

    const material = pickZoneCoverMaterial(data, size, all);
    expect(material.a).toBeGreaterThanOrEqual(168);
    expect(material.a).toBeLessThanOrEqual(175);
    expect(material.r).toBeGreaterThanOrEqual(252);
    expect(material.r).toBeLessThanOrEqual(253);
  });

  it('на прозрачном месте подложка прозрачная — текст ляжет прямо на снимок', () => {
    expect(pickZoneCoverMaterial(filled(size, [0, 0, 0, 0]), size, all)).toEqual({
      r: 0,
      g: 0,
      b: 0,
      a: 0,
    });
  });

  it('считает только прямоугольник зоны', () => {
    const data = filled(size, [10, 20, 30, 255]);
    // верхний левый пиксель — чужой
    data[0] = 200;
    data[1] = 200;
    data[2] = 200;

    expect(pickZoneCoverMaterial(data, size, { x: 1, y: 1, width: 3, height: 3 })).toEqual({
      r: 10,
      g: 20,
      b: 30,
      a: 255,
    });
  });

  it('пустой прямоугольник — прозрачный материал, без исключения', () => {
    expect(
      pickZoneCoverMaterial(filled(size, [1, 2, 3, 4]), size, { x: 2, y: 2, width: 0, height: 0 })
    ).toEqual({
      r: 0,
      g: 0,
      b: 0,
      a: 0,
    });
  });
});
