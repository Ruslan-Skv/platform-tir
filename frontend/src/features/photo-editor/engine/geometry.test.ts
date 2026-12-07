import { DEFAULT_PHOTO_EDIT } from '../model/photo-edit.defaults';
import type { PhotoEdit } from '../model/photo-edit.types';
import {
  clampCrop,
  cropAspectFor,
  fitCropAspect,
  moveCrop,
  orientedSize,
  photoGeometry,
  rectFromRelative,
  rectToRelative,
  resizeCrop,
  straightenInnerRect,
  straightenLimit,
  straightenedSize,
} from './geometry';

const degToRad = (degrees: number): number => (degrees * Math.PI) / 180;

describe('orientedSize', () => {
  it('прямые углы меняют стороны местами, 0 и 180 оставляют как есть', () => {
    const size = { width: 4000, height: 3000 };
    expect(orientedSize(size, 0)).toEqual({ width: 4000, height: 3000 });
    expect(orientedSize(size, 180)).toEqual({ width: 4000, height: 3000 });
    expect(orientedSize(size, 90)).toEqual({ width: 3000, height: 4000 });
    expect(orientedSize(size, 270)).toEqual({ width: 3000, height: 4000 });
  });
});

describe('straightenedSize', () => {
  it('наклонённый снимок занимает больший прямоугольник — охватывающий', () => {
    const size = straightenedSize({ width: 3000, height: 4000 }, 10);
    expect(size.width).toBeCloseTo(
      3000 * Math.cos(degToRad(10)) + 4000 * Math.sin(degToRad(10)),
      6
    );
    expect(size.height).toBeCloseTo(
      3000 * Math.sin(degToRad(10)) + 4000 * Math.cos(degToRad(10)),
      6
    );
  });

  it('наклон в другую сторону даёт тот же охват', () => {
    expect(straightenedSize({ width: 3000, height: 4000 }, -10)).toEqual(
      straightenedSize({ width: 3000, height: 4000 }, 10)
    );
  });

  it('без наклона — сам снимок', () => {
    expect(straightenedSize({ width: 3000, height: 4000 }, 0)).toEqual({
      width: 3000,
      height: 4000,
    });
  });
});

describe('straightenLimit', () => {
  it('обычным снимкам доступен весь диапазон ±15°', () => {
    expect(straightenLimit(4 / 3)).toBe(15);
    expect(straightenLimit(3 / 4)).toBe(15);
    expect(straightenLimit(9 / 16)).toBe(15);
  });

  it('у очень вытянутого снимка наклон ограничен — иначе кадр не поместится', () => {
    const limit = straightenLimit(0.2);
    expect(limit).toBeGreaterThan(11);
    expect(limit).toBeLessThan(11.4);
    expect(straightenLimit(5)).toBeCloseTo(limit, 6);
  });

  it('с некорректной пропорцией наклона нет', () => {
    expect(straightenLimit(0)).toBe(0);
    expect(straightenLimit(Number.NaN)).toBe(0);
  });
});

describe('straightenInnerRect', () => {
  const sizes = [
    { width: 4000, height: 3000 },
    { width: 3000, height: 4000 },
    { width: 4032, height: 3024 },
    { width: 3024, height: 4032 },
    { width: 1920, height: 1920 },
    { width: 6000, height: 4000 },
  ];

  it.each(sizes)('автокадр $width×$height лежит целиком внутри наклонённого снимка', (size) => {
    for (const degrees of [-15, -11.3, -7.5, -3, 3, 7.5, 11.3, 15]) {
      const outer = straightenedSize(size, degrees);
      const inner = straightenInnerRect(degrees, size.width / size.height);
      const rect = rectFromRelative(inner, outer);
      const halfWidth = rect.width / 2;
      const halfHeight = rect.height / 2;
      const cos = Math.cos(degToRad(degrees));
      const sin = Math.sin(degToRad(degrees));
      let touches = false;
      for (const u of [-halfWidth, halfWidth]) {
        for (const v of [-halfHeight, halfHeight]) {
          // угол автокадра поворачиваем обратно — в систему самого снимка
          const x = u * cos - v * sin;
          const y = u * sin + v * cos;
          expect(Math.abs(x)).toBeLessThanOrEqual(size.width / 2 + 1e-6);
          expect(Math.abs(y)).toBeLessThanOrEqual(size.height / 2 + 1e-6);
          if (Math.abs(x) > size.width / 2 - 1e-6 || Math.abs(y) > size.height / 2 - 1e-6) {
            touches = true;
          }
        }
      }
      // автокадр наибольший: хотя бы один угол упирается в край снимка
      expect(touches).toBe(true);
    }
  });

  it('автокадр наибольший: чуть больший прямоугольник уже выходит за снимок', () => {
    const size = { width: 4000, height: 3000 };
    const outer = straightenedSize(size, 8);
    const rect = rectFromRelative(straightenInnerRect(8, size.width / size.height), outer);
    const halfWidth = (rect.width / 2) * 1.001;
    const halfHeight = (rect.height / 2) * 1.001;
    const cos = Math.cos(degToRad(8));
    const sin = Math.sin(degToRad(8));
    const outside = [-1, 1].some((sign) => {
      const x = halfWidth * cos - sign * halfHeight * sin;
      const y = halfWidth * sin + sign * halfHeight * cos;
      return Math.abs(x) > size.width / 2 || Math.abs(y) > size.height / 2;
    });
    expect(outside).toBe(true);
  });

  it('без наклона автокадр — весь снимок', () => {
    expect(straightenInnerRect(0, 4 / 3)).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });

  it('наклон в любую сторону даёт одинаковый автокадр', () => {
    expect(straightenInnerRect(-9, 4 / 3)).toEqual(straightenInnerRect(9, 4 / 3));
  });

  it('горизонтальный снимок после выравнивания становится шире: сверху и снизу срезается больше', () => {
    const size = { width: 4000, height: 3000 };
    const inner = rectFromRelative(straightenInnerRect(15, 4 / 3), straightenedSize(size, 15));
    expect(inner.width / inner.height).toBeGreaterThan(4 / 3);
    // от ширины остаётся большая доля, чем от высоты
    expect(inner.width / 4000).toBeGreaterThan(inner.height / 3000);
  });
});

describe('photoGeometry', () => {
  const source = { width: 4000, height: 3000 };

  it('без правок кадр — весь снимок', () => {
    const geometry = photoGeometry(source, DEFAULT_PHOTO_EDIT);
    expect(geometry.oriented).toEqual({ width: 4000, height: 3000 });
    expect(geometry.straightened).toEqual({ width: 4000, height: 3000 });
    expect(geometry.crop).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    expect(geometry.frame).toEqual({ width: 4000, height: 3000 });
  });

  it('после поворота на 90° снимок вертикальный', () => {
    const geometry = photoGeometry(source, { ...DEFAULT_PHOTO_EDIT, rotation: 90 });
    expect(geometry.frame).toEqual({ width: 3000, height: 4000 });
  });

  it('заданный кадр — доли выпрямленного снимка', () => {
    const geometry = photoGeometry(source, {
      ...DEFAULT_PHOTO_EDIT,
      crop: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
    });
    expect(geometry.frame).toEqual({ width: 2000, height: 1500 });
  });

  it('с выравниванием кадр по умолчанию — автокадр без пустых углов', () => {
    const geometry = photoGeometry(source, { ...DEFAULT_PHOTO_EDIT, straighten: 10 });
    const outer = straightenedSize(source, 10);
    expect(geometry.straightened.width).toBeCloseTo(outer.width, 6);
    expect(geometry.crop).toEqual(straightenInnerRect(10, 4 / 3));
    expect(geometry.frame.width).toBeLessThan(4000);
    expect(geometry.frame.height).toBeLessThan(3000);
  });

  it('кадр не выходит за снимок и не схлопывается', () => {
    const geometry = photoGeometry(source, {
      ...DEFAULT_PHOTO_EDIT,
      crop: { x: 0.95, y: -0.2, width: 0.004, height: 5 },
    });
    expect(geometry.crop.x).toBeGreaterThanOrEqual(0);
    expect(geometry.crop.x + geometry.crop.width).toBeLessThanOrEqual(1);
    expect(geometry.crop.y).toBeGreaterThanOrEqual(0);
    expect(geometry.crop.width).toBeGreaterThan(0);
  });
});

describe('rectFromRelative / rectToRelative', () => {
  it('туда и обратно — то же место при любом масштабе показа', () => {
    const rect = { x: 120.5, y: 33.25, width: 400, height: 250 };
    const restored = rectFromRelative(rectToRelative(rect, { width: 1600, height: 1200 }), {
      width: 3200,
      height: 2400,
    });
    expect(restored.x).toBeCloseTo(241, 6);
    expect(restored.y).toBeCloseTo(66.5, 6);
    expect(restored.width).toBeCloseTo(800, 6);
    expect(restored.height).toBeCloseTo(500, 6);
  });
});

describe('fitCropAspect', () => {
  it('квадрат в горизонтальной рамке ограничен по высоте и стоит по центру', () => {
    expect(fitCropAspect({ width: 400, height: 300 }, 1)).toEqual({
      x: 50,
      y: 0,
      width: 300,
      height: 300,
    });
  });

  it('широкий формат ограничен по ширине', () => {
    const rect = fitCropAspect({ width: 400, height: 300 }, 16 / 9);
    expect(rect.width).toBeCloseTo(400, 6);
    expect(rect.height).toBeCloseTo(225, 6);
    expect(rect.y).toBeCloseTo(37.5, 6);
  });

  it('кадр вокруг центра, заданного близко к краю, не выходит за рамку', () => {
    expect(fitCropAspect({ width: 400, height: 300 }, 1, { x: 10, y: 10 })).toEqual({
      x: 0,
      y: 0,
      width: 300,
      height: 300,
    });
  });
});

describe('clampCrop', () => {
  it('кадр возвращается внутрь рамки', () => {
    expect(
      clampCrop({ x: -20, y: 290, width: 100, height: 100 }, { width: 400, height: 300 })
    ).toEqual({
      x: 0,
      y: 200,
      width: 100,
      height: 100,
    });
  });

  it('слишком большой кадр ужимается до рамки', () => {
    expect(
      clampCrop({ x: 50, y: 50, width: 800, height: 20 }, { width: 400, height: 300 })
    ).toEqual({
      x: 0,
      y: 50,
      width: 400,
      height: 20,
    });
  });

  it('кадр не схлопывается', () => {
    const rect = clampCrop({ x: 10, y: 10, width: 0, height: -5 }, { width: 400, height: 300 });
    expect(rect.width).toBe(8);
    expect(rect.height).toBe(8);
  });
});

describe('moveCrop', () => {
  const bounds = { width: 400, height: 300 };

  it('двигается на dx/dy', () => {
    expect(moveCrop({ x: 10, y: 10, width: 100, height: 80 }, 30, 40, bounds)).toEqual({
      x: 40,
      y: 50,
      width: 100,
      height: 80,
    });
  });

  it('у края рамки останавливается', () => {
    expect(moveCrop({ x: 350, y: 10, width: 100, height: 80 }, 500, 0, bounds)).toEqual({
      x: 300,
      y: 10,
      width: 100,
      height: 80,
    });
  });
});

describe('resizeCrop', () => {
  const bounds = { width: 100, height: 100 };

  it('свободный кадр: за юго-восточный угол меняются ширина и высота', () => {
    const start = { x: 10, y: 20, width: 50, height: 40 };
    expect(resizeCrop(start, 'se', 20, -10, bounds, null)).toEqual({
      x: 10,
      y: 20,
      width: 70,
      height: 30,
    });
  });

  it('свободный кадр: за северо-западный угол противоположный угол стоит на месте', () => {
    const start = { x: 10, y: 20, width: 50, height: 40 };
    expect(resizeCrop(start, 'nw', 5, 8, bounds, null)).toEqual({
      x: 15,
      y: 28,
      width: 45,
      height: 32,
    });
  });

  it('свободный кадр не выходит за рамку — сторона останавливается на краю', () => {
    const start = { x: 90, y: 90, width: 8, height: 8 };
    expect(resizeCrop(start, 'se', 100, 100, bounds, null)).toEqual({
      x: 90,
      y: 90,
      width: 10,
      height: 10,
    });
    expect(
      resizeCrop({ x: 2, y: 2, width: 50, height: 50 }, 'nw', -100, -100, bounds, null)
    ).toEqual({
      x: 0,
      y: 0,
      width: 52,
      height: 52,
    });
  });

  it('кадр не схлопывается при растягивании навстречу', () => {
    const start = { x: 20, y: 20, width: 60, height: 60 };
    const rect = resizeCrop(start, 'se', -100, -100, bounds, null);
    expect(rect.width).toBe(8);
    expect(rect.height).toBe(8);
    expect(rect.x).toBe(20);
    expect(rect.y).toBe(20);
  });

  it('с пропорциями за угол кадр масштабируется, а противоположный угол стоит', () => {
    const start = { x: 10, y: 10, width: 60, height: 60 };
    // по горизонтали изменение больше — оно и задаёт масштаб
    expect(resizeCrop(start, 'se', 30, 10, bounds, 1)).toEqual({
      x: 10,
      y: 10,
      width: 90,
      height: 90,
    });
  });

  it('с пропорциями кадр не выйдет за рамку — уменьшится вокруг неподвижного угла', () => {
    const start = { x: 20, y: 20, width: 60, height: 60 };
    expect(resizeCrop(start, 'se', 200, 200, bounds, 1)).toEqual({
      x: 20,
      y: 20,
      width: 80,
      height: 80,
    });
  });

  it('с пропорциями боковая ручка тянет сторону, вторая следует и кадр остаётся на своей оси', () => {
    const start = { x: 20, y: 20, width: 60, height: 60 };
    expect(resizeCrop(start, 'e', 20, 0, bounds, 1)).toEqual({
      x: 10,
      y: 10,
      width: 80,
      height: 80,
    });
    expect(resizeCrop(start, 'n', 0, 10, bounds, 1)).toEqual({
      x: 25,
      y: 25,
      width: 50,
      height: 50,
    });
  });

  it('с пропорциями кадр остаётся с теми же пропорциями при любом растягивании', () => {
    const start = { x: 20, y: 20, width: 60, height: 45 };
    const rect = resizeCrop(start, 'ne', -37, 61, bounds, 4 / 3);
    expect(rect.width / rect.height).toBeCloseTo(4 / 3, 6);
    expect(rect.x).toBeCloseTo(20, 6);
    expect(rect.y).toBeGreaterThanOrEqual(0);
    expect(rect.y + rect.height).toBeLessThanOrEqual(100);
  });
});

describe('cropAspectFor', () => {
  it('свободный кадр и рамка без шаблона пропорций не задают', () => {
    expect(cropAspectFor('free', { original: 1.5, template: 0.75 })).toBeNull();
    expect(cropAspectFor('template', { original: 1.5, template: null })).toBeNull();
  });

  it('исходный и формат шаблона берут пропорции из контекста, остальные — свои', () => {
    expect(cropAspectFor('original', { original: 1.5, template: 0.75 })).toBe(1.5);
    expect(cropAspectFor('template', { original: 1.5, template: 0.75 })).toBe(0.75);
    expect(cropAspectFor('square', { original: 1.5, template: null })).toBe(1);
    expect(cropAspectFor('9:16', { original: 1.5, template: null })).toBe(9 / 16);
  });
});

describe('кадр в долях и пикселях', () => {
  it('доли не зависят от масштаба показа: превью и экспорт дают одинаковый кадр', () => {
    const edit: PhotoEdit = {
      ...DEFAULT_PHOTO_EDIT,
      crop: { x: 0.2, y: 0.1, width: 0.5, height: 0.6 },
    };
    const full = photoGeometry({ width: 4000, height: 3000 }, edit);
    const preview = photoGeometry({ width: 1600, height: 1200 }, edit);
    expect(preview.crop).toEqual(full.crop);
    expect(preview.frame.width / preview.frame.height).toBeCloseTo(
      full.frame.width / full.frame.height,
      6
    );
    expect(full.frame).toEqual({ width: 2000, height: 1800 });
  });
});
