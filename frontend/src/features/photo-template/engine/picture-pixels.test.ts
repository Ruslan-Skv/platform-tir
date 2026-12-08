import { createLayer } from '../document/template-document';
import type { PictureLayer, TemplateLayer } from '../document/types';
import {
  applyRectFills,
  collectPictureBackdrops,
  findBackdropTarget,
  resolveBackdropFills,
  toPicturePixels,
} from './picture-pixels';

const SIZE = { width: 1000, height: 800 };

function layer<K extends TemplateLayer['type']>(type: K, patch: Partial<TemplateLayer> = {}) {
  return { ...createLayer(type, SIZE), ...patch } as Extract<TemplateLayer, { type: K }>;
}

describe('findBackdropTarget', () => {
  it('ближайшая картинка ниже; место под фото прерывает поиск', () => {
    const layers = [
      layer('photo', { id: 'photo' }),
      layer('picture', { id: 'bg' }),
      layer('shape', { id: 'plate' }),
      layer('text', { id: 'caption' }),
      layer('picture', { id: 'logo' }),
      layer('text', { id: 'top' }),
    ];

    expect(findBackdropTarget(layers, 3)).toBe(1);
    // между plate и photo нет картинки
    expect(findBackdropTarget(layers, 1)).toBeNull();
    expect(findBackdropTarget(layers, 5)).toBe(4);
  });

  it('слой лежит мимо картинки — подложке нечего закрывать', () => {
    const layers = [
      layer('picture', { id: 'bg', x: 0, y: 0, width: 100, height: 100 }),
      layer('shape', { id: 'aside', x: 200, y: 200, width: 100, height: 100 }),
      layer('icon', { id: 'over', x: 50, y: 50, width: 60, height: 60 }),
      layer('text', { id: 'tilted', x: 500, y: 500, width: 100, height: 40, rotation: 30 }),
    ];

    expect(findBackdropTarget(layers, 1)).toBeNull();
    expect(findBackdropTarget(layers, 2)).toBe(0);
    // повёрнутый слой может попадать на картинку — настройка остаётся
    expect(findBackdropTarget(layers, 3)).toBe(0);
  });
});

describe('collectPictureBackdrops', () => {
  const picture = layer('picture', {
    id: 'bg',
    src: '/bg.png',
    x: 0,
    y: 0,
    width: 1000,
    height: 800,
  });

  it('берёт видимые неповёрнутые слои с подложкой до следующей картинки или места под фото', () => {
    const layers = [
      picture,
      layer('text', { id: 'a', x: 10, y: 10, width: 100, height: 40, backdrop: { type: 'match' } }),
      layer('text', { id: 'none', backdrop: { type: 'none' } }),
      layer('text', { id: 'hidden', visible: false, backdrop: { type: 'match' } }),
      layer('text', { id: 'rotated', rotation: 30, backdrop: { type: 'match' } }),
      layer('shape', {
        id: 'plate',
        x: 200,
        y: 100,
        width: 300,
        height: 50,
        backdrop: { type: 'color', color: '#abcdef' },
      }),
      layer('picture', { id: 'logo', src: '/logo.png', backdrop: { type: 'match' } }),
      layer('text', {
        id: 'after',
        x: 400,
        y: 300,
        width: 100,
        height: 50,
        backdrop: { type: 'match' },
      }),
    ];

    expect(collectPictureBackdrops(layers, 0)).toEqual([
      { rect: { x: 10, y: 10, width: 100, height: 40 }, fill: 'match' },
      { rect: { x: 200, y: 100, width: 300, height: 50 }, fill: 'color', color: '#abcdef' },
    ]);
    // подложка текста над логотипом чистит сам логотип, а не фон
    expect(collectPictureBackdrops(layers, 6)).toEqual([
      { rect: { x: 400, y: 300, width: 100, height: 50 }, fill: 'match' },
    ]);
  });

  it('подложки не действуют между повёрнутыми слоями', () => {
    const rotatedPicture = { ...picture, rotation: 90 } as PictureLayer;
    const layers = [rotatedPicture, layer('text', { id: 'a', backdrop: { type: 'match' } })];
    expect(collectPictureBackdrops(layers, 0)).toEqual([]);
  });
});

describe('toPicturePixels', () => {
  const picture = { x: 100, y: 100, width: 200, height: 100 };

  it('пересчитывает прямоугольник холста в пиксели картинки и округляет наружу', () => {
    expect(
      toPicturePixels({ x: 110, y: 105, width: 50, height: 20 }, picture, 2, {
        width: 400,
        height: 200,
      })
    ).toEqual({
      x: 20,
      y: 10,
      width: 100,
      height: 40,
    });
    // дробные края округляются наружу и обрезаются по границам картинки
    expect(
      toPicturePixels({ x: 99.5, y: 99.5, width: 10.5, height: 10.5 }, picture, 2, {
        width: 400,
        height: 200,
      })
    ).toEqual({ x: 0, y: 0, width: 20, height: 20 });
  });

  it('обрезает по границам картинки; вне картинки — null', () => {
    expect(
      toPicturePixels({ x: 500, y: 500, width: 10, height: 10 }, picture, 1, {
        width: 200,
        height: 100,
      })
    ).toBeNull();
  });
});

describe('resolveBackdropFills и applyRectFills', () => {
  /** Картинка 4×2: слева белый мат, справа чёрный */
  function sample(): { data: Uint8ClampedArray; size: { width: number; height: number } } {
    const size = { width: 4, height: 2 };
    const data = new Uint8ClampedArray(size.width * size.height * 4);
    for (let y = 0; y < size.height; y += 1) {
      for (let x = 0; x < size.width; x += 1) {
        const i = (y * size.width + x) * 4;
        const white = x < 2;
        data[i] = data[i + 1] = data[i + 2] = white ? 255 : 0;
        data[i + 3] = 255;
      }
    }
    return { data, size };
  }

  it('«как вокруг» берёт материал, которого в прямоугольнике больше всего', () => {
    const { data, size } = sample();
    const fills = resolveBackdropFills(
      data,
      size,
      { x: 0, y: 0, width: size.width, height: size.height },
      1,
      [{ rect: { x: 0, y: 0, width: 3, height: 2 }, fill: 'match' }]
    );
    expect(fills).toEqual([
      { rect: { x: 0, y: 0, width: 3, height: 2 }, material: { r: 255, g: 255, b: 255, a: 255 } },
    ]);
  });

  it('свой цвет даёт непрозрачный материал', () => {
    const { data, size } = sample();
    const fills = resolveBackdropFills(data, size, { x: 0, y: 0, width: 4, height: 2 }, 1, [
      { rect: { x: 1, y: 0, width: 1, height: 2 }, fill: 'color', color: '#102030' },
    ]);
    expect(fills).toEqual([
      { rect: { x: 1, y: 0, width: 1, height: 2 }, material: { r: 16, g: 32, b: 48, a: 255 } },
    ]);
  });

  it('подложка заменяет пиксели вместе с прозрачностью', () => {
    const { data, size } = sample();
    applyRectFills(data, size, [
      { rect: { x: 2, y: 0, width: 1, height: 2 }, material: { r: 10, g: 20, b: 30, a: 40 } },
    ]);
    const pixel = (x: number, y: number) =>
      Array.from(data.subarray((y * size.width + x) * 4, (y * size.width + x) * 4 + 4));
    expect(pixel(2, 0)).toEqual([10, 20, 30, 40]);
    expect(pixel(2, 1)).toEqual([10, 20, 30, 40]);
    expect(pixel(1, 0)).toEqual([255, 255, 255, 255]);
    expect(pixel(3, 0)).toEqual([0, 0, 0, 255]);
  });
});
