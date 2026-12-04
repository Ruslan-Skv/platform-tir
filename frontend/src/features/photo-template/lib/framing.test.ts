import type { PhotoFraming } from '@/shared/api/photo';

import {
  computePhotoPlacement,
  defaultFraming,
  moveFraming,
  normalizeFraming,
  zoomFraming,
} from './framing';

/** Кадр макета ПСК: снимок лежит под всей рамкой, а не только в прозрачном окне. */
const FRAME = { x: 0, y: 0, width: 3024, height: 4032 };

describe('computePhotoPlacement', () => {
  it('«заполнить»: снимок 3:4 ложится на кадр 3:4 точно по границам', () => {
    const placement = computePhotoPlacement(FRAME, 3000, 4000, defaultFraming(3024, 4032));

    expect(placement.width).toBeCloseTo(3024, 6);
    expect(placement.height).toBeCloseTo(4032, 6);
    expect(placement.dx).toBeCloseTo(0, 6);
    expect(placement.dy).toBeCloseTo(0, 6);
  });

  it('«заполнить»: горизонтальный снимок обрезается по бокам и уходит под шапку и подвал', () => {
    const placement = computePhotoPlacement(FRAME, 4000, 3000, defaultFraming(3024, 4032));

    expect(placement.height).toBeCloseTo(4032, 6);
    expect(placement.dy).toBeCloseTo(0, 6);
    // ширина больше кадра — лишнее уходит за левый и правый край
    expect(placement.width).toBeGreaterThan(FRAME.width);
    expect(placement.dx).toBeLessThan(FRAME.x);
    expect(placement.dx + placement.width).toBeGreaterThan(FRAME.x + FRAME.width);
  });

  it('«вписать»: снимок целиком внутри кадра, по центру, с полями сверху и снизу', () => {
    const framing: PhotoFraming = { ...defaultFraming(3024, 4032), fit: 'contain' };
    const placement = computePhotoPlacement(FRAME, 4000, 4000, framing);

    expect(placement.width).toBeCloseTo(3024, 6);
    expect(placement.height).toBeCloseTo(3024, 6);
    expect(placement.dx).toBeCloseTo(0, 6);
    expect(placement.dy).toBeCloseTo((4032 - 3024) / 2, 6);
  });

  it('zoom увеличивает от базового масштаба', () => {
    const base = computePhotoPlacement(FRAME, 3000, 4000, defaultFraming(3024, 4032));
    const zoomed = computePhotoPlacement(FRAME, 3000, 4000, {
      ...defaultFraming(3024, 4032),
      zoom: 2,
    });

    expect(zoomed.width).toBeCloseTo(base.width * 2, 6);
    expect(zoomed.height).toBeCloseTo(base.height * 2, 6);
  });

  it('смещение 0 и 1 прижимают снимок к краям кадра', () => {
    const left = computePhotoPlacement(FRAME, 4000, 3000, {
      ...defaultFraming(3024, 4032),
      offsetX: 0,
    });
    const right = computePhotoPlacement(FRAME, 4000, 3000, {
      ...defaultFraming(3024, 4032),
      offsetX: 1,
    });

    expect(left.dx).toBeCloseTo(FRAME.x, 6);
    expect(right.dx + right.width).toBeCloseTo(FRAME.x + FRAME.width, 6);
  });
});

describe('moveFraming', () => {
  it('сдвиг мышью вправо двигает снимок вправо и не выпускает за край кадра', () => {
    const start = defaultFraming(3024, 4032);
    const before = computePhotoPlacement(FRAME, 4000, 3000, start);
    const moved = moveFraming(start, FRAME, 4000, 3000, 100, 0);
    const after = computePhotoPlacement(FRAME, 4000, 3000, moved);

    expect(after.dx).toBeGreaterThan(before.dx);
    // край кадра не оголён
    expect(after.dx + after.width).toBeGreaterThanOrEqual(FRAME.x + FRAME.width);
  });

  it('большой сдвиг влево упирается в левый край кадра', () => {
    const moved = moveFraming(defaultFraming(3024, 4032), FRAME, 4000, 3000, -100000, 0);
    const placement = computePhotoPlacement(FRAME, 4000, 3000, moved);

    // кадр заполнен с запасом: «край» для обрезанного по бокам снимка — максимальное смещение
    expect(moved.offsetX).toBe(1);
    expect(placement.dx + placement.width).toBeGreaterThanOrEqual(FRAME.x + FRAME.width);
  });
});

describe('zoomFraming', () => {
  it('точка под центром кадра остаётся на месте при изменении масштаба', () => {
    const start: PhotoFraming = {
      ...defaultFraming(3024, 4032),
      zoom: 1.4,
      offsetX: 0.2,
      offsetY: 0.8,
    };
    const before = computePhotoPlacement(FRAME, 3000, 4000, start);
    const zoomed = zoomFraming(start, FRAME, 3000, 4000, 2.5);
    const after = computePhotoPlacement(FRAME, 3000, 4000, zoomed);

    const centerX = FRAME.x + FRAME.width / 2;
    const centerY = FRAME.y + FRAME.height / 2;
    const focusBefore = (centerX - before.dx) / before.width;
    const focusAfter = (centerX - after.dx) / after.width;
    const focusBeforeY = (centerY - before.dy) / before.height;
    const focusAfterY = (centerY - after.dy) / after.height;

    expect(zoomed.zoom).toBe(2.5);
    expect(focusAfter).toBeCloseTo(focusBefore, 5);
    expect(focusAfterY).toBeCloseTo(focusBeforeY, 5);
  });

  it('zoom не опускается ниже базового масштаба', () => {
    expect(zoomFraming(defaultFraming(3024, 4032), FRAME, 3000, 4000, 0.5).zoom).toBe(1);
  });
});

describe('normalizeFraming', () => {
  it('не объект — null', () => {
    expect(normalizeFraming(null, { width: 1, height: 1 })).toBeNull();
    expect(normalizeFraming('cover', { width: 1, height: 1 })).toBeNull();
    expect(normalizeFraming([1], { width: 1, height: 1 })).toBeNull();
  });

  it('обрезает выходящие за пределы значения', () => {
    expect(
      normalizeFraming(
        { fit: 'contain', zoom: 0.2, offsetX: 7, offsetY: -3, width: 3024, height: 4032 },
        { width: 1000, height: 2000 }
      )
    ).toEqual({ fit: 'contain', zoom: 1, offsetX: 1, offsetY: 0, width: 3024, height: 4032 });
  });

  it('подставляет размер шаблона, если размеры не переданы', () => {
    expect(normalizeFraming({}, { width: 1000.4, height: 2000.6 })).toEqual({
      fit: 'cover',
      zoom: 1,
      offsetX: 0.5,
      offsetY: 0.5,
      width: 1000,
      height: 2001,
    });
  });
});
