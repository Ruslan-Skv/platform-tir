import { createLayer } from '../document/template-document';
import type { TemplateLayer } from '../document/types';
import {
  constrainFragmentRect,
  fragmentInsertIndex,
  pictureFragmentRect,
  pictureFragmentScale,
  removeFragmentBackground,
} from './picture-fragment';

const SIZE = { width: 3024, height: 4032 };

function layer<K extends TemplateLayer['type']>(type: K, patch: Record<string, unknown> = {}) {
  return { ...createLayer(type, SIZE), ...patch } as Extract<TemplateLayer, { type: K }>;
}

const WHITE_MATTE = [255, 255, 255, 171];
const RED = [240, 45, 31, 255];

/** Полупрозрачный элемент поверх такого же полупрозрачного фона: прозрачность и цвет пикселя. */
function overMatte(color: number[], share: number): number[] {
  const matteAlpha = WHITE_MATTE[3] / 255;
  const alpha = share + (1 - share) * matteAlpha;
  return [
    ...color
      .slice(0, 3)
      .map((channel, i) =>
        Math.round((share * channel + (1 - share) * matteAlpha * WHITE_MATTE[i]) / alpha)
      ),
    Math.round(alpha * 255),
  ];
}

function fragment(rows: number[][][]): {
  data: Uint8ClampedArray;
  size: { width: number; height: number };
} {
  const size = { width: rows[0].length, height: rows.length };
  const data = new Uint8ClampedArray(size.width * size.height * 4);
  rows.flat().forEach((pixel, index) => data.set(pixel, index * 4));
  return { data, size };
}

const pixelAt = (image: ReturnType<typeof fragment>, x: number, y: number) =>
  Array.from(
    image.data.subarray((y * image.size.width + x) * 4, (y * image.size.width + x) * 4 + 4)
  );

/**
 * Пиксель равен ожидаемому с точностью до округления: цвет края округлялся дважды,
 * и на маленькую долю пикселя ошибка растягивается — у четверти пикселя она до 4 уровней.
 */
const nearPixel = (
  image: ReturnType<typeof fragment>,
  x: number,
  y: number,
  expected: number[],
  tolerance = 1
) => [
  ...pixelAt(image, x, y)
    .slice(0, 3)
    .map((channel, i) => Math.abs(channel - expected[i]) <= tolerance),
  pixelAt(image, x, y)[3] === expected[3],
];

describe('pictureFragmentScale', () => {
  it('картинка в натуральную величину и увеличенная — в разрешении файла, без растягивания', () => {
    expect(
      pictureFragmentScale({ x: 0, y: 0, width: 2000, height: 1000 }, { width: 2000, height: 1000 })
    ).toBe(1);
    expect(
      pictureFragmentScale({ x: 0, y: 0, width: 4000, height: 2000 }, { width: 2000, height: 1000 })
    ).toBe(0.5);
    // слой вдвое меньше файла: в пиксель макета попадают два пикселя файла
    expect(
      pictureFragmentScale({ x: 0, y: 0, width: 1000, height: 500 }, { width: 2000, height: 1000 })
    ).toBe(2);
  });

  it('огромная картинка уменьшается до лимита, чтобы поместиться в памяти', () => {
    const scale = pictureFragmentScale(
      { x: 0, y: 0, width: 8192, height: 8192 },
      { width: 8192, height: 8192 }
    );
    expect(scale).toBeCloseTo(0.5, 6);
  });
});

describe('pictureFragmentRect', () => {
  const picture = { x: 100, y: 100, width: 200, height: 100 };

  it('пересчитывает выделение в пиксели файла и обратно в место на холсте', () => {
    expect(pictureFragmentRect({ x: 110, y: 105, width: 50, height: 20 }, picture, 2)).toEqual({
      pixels: { x: 20, y: 10, width: 100, height: 40 },
      rect: { x: 110, y: 105, width: 50, height: 20 },
    });
  });

  it('дробные края округляются наружу, и слой фрагмента накрывает ровно эти пиксели', () => {
    expect(
      pictureFragmentRect({ x: 99.5, y: 99.5, width: 10.5, height: 10.5 }, picture, 2)
    ).toEqual({
      pixels: { x: 0, y: 0, width: 20, height: 20 },
      rect: { x: 100, y: 100, width: 10, height: 10 },
    });
  });

  it('выделение мимо картинки — null', () => {
    expect(pictureFragmentRect({ x: 500, y: 500, width: 10, height: 10 }, picture, 1)).toBeNull();
  });
});

describe('constrainFragmentRect', () => {
  const picture = { x: 100, y: 100, width: 200, height: 100 };

  it('выделение внутри картинки остаётся где было', () => {
    const rect = { x: 150, y: 130, width: 60, height: 20 };
    expect(constrainFragmentRect(rect, picture)).toEqual(rect);
  });

  it('вышедшее за край сдвигается обратно, дробные края не дробятся', () => {
    expect(constrainFragmentRect({ x: 90, y: 280, width: 50, height: 20 }, picture)).toEqual({
      x: 100,
      y: 180,
      width: 50,
      height: 20,
    });
  });

  it('крупнее картинки — ужимается до её краёв', () => {
    expect(constrainFragmentRect({ x: -500, y: 0, width: 5000, height: 5000 }, picture)).toEqual(
      picture
    );
  });
});

describe('fragmentInsertIndex', () => {
  const layout = layer('picture', { id: 'layout', src: '/layout.png' });

  it('над картинкой и над слоями, что чистят её подложками, — до следующей картинки', () => {
    const layers = [
      layer('photo', { id: 'photo' }),
      layout,
      layer('text', { id: 'old-title', backdrop: { type: 'match' } }),
      layer('icon', { id: 'old-icon' }),
      layer('picture', { id: 'logo', src: '/logo.png' }),
      layer('text', { id: 'caption' }),
    ];

    expect(fragmentInsertIndex(layers, 'layout')).toBe(4);
    // у верхней картинки своих чистящих слоёв нет — фрагмент встаёт сразу за ней
    expect(fragmentInsertIndex(layers, 'logo')).toBe(6);
  });

  it('последняя картинка в документе — фрагмент встаёт наверх', () => {
    expect(fragmentInsertIndex([layer('photo', { id: 'photo' }), layout], 'layout')).toBe(2);
  });

  it('картинки нет в документе — наверх', () => {
    expect(fragmentInsertIndex([layout], 'missing')).toBe(1);
  });
});

describe('removeFragmentBackground', () => {
  it('полупрозрачный фон: элемент сохраняет свой цвет, края — плавные, фон исчезает', () => {
    const image = fragment([
      [WHITE_MATTE, overMatte(RED, 0.5), RED],
      [[255, 255, 253, 171], overMatte(RED, 0.25), RED],
    ]);

    const background = removeFragmentBackground(image.data, image.size);

    // фон — среднее по самой частой ячейке: шум экспорта в неё попадает
    expect(background).toEqual({ r: 255, g: 255, b: 254, a: 171 });
    // фон и шум экспорта рядом с ним — прозрачные
    expect(pixelAt(image, 0, 0)[3]).toBe(0);
    expect(pixelAt(image, 0, 1)[3]).toBe(0);
    // элемент целиком — непрозрачный и своего цвета
    expect(pixelAt(image, 2, 0)).toEqual(RED);
    // сглаженный край: доля пикселя — полупрозрачный красный своего цвета
    expect(nearPixel(image, 1, 0, [240, 45, 31, 128])).toEqual([true, true, true, true]);
    expect(nearPixel(image, 1, 1, [240, 45, 31, 64], 4)).toEqual([true, true, true, true]);
  });

  it('непрозрачный фон: доля элемента ищется по цвету — серый становится чёрным наполовину', () => {
    const image = fragment([
      [
        [255, 255, 255, 255],
        [128, 128, 128, 255],
        [0, 0, 0, 255],
      ],
    ]);

    removeFragmentBackground(image.data, image.size);

    expect(pixelAt(image, 0, 0)[3]).toBe(0);
    expect(pixelAt(image, 1, 0)).toEqual([0, 0, 0, 127]);
    expect(pixelAt(image, 2, 0)).toEqual([0, 0, 0, 255]);
  });

  it('прозрачный фон не трогается: за элементом и так ничего нет', () => {
    const image = fragment([[[0, 0, 0, 0], RED, [10, 200, 30, 90]]]);
    const before = Array.from(image.data);

    const background = removeFragmentBackground(image.data, image.size);

    expect(background).toEqual({ r: 0, g: 0, b: 0, a: 0 });
    expect(Array.from(image.data)).toEqual(before);
  });
});
