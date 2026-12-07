import { createEmptyDocument, createLayer } from '../document/template-document';
import {
  alignRect,
  buildSnapTargets,
  clampLayerRect,
  moveRect,
  resizeLayerRect,
  rotationFromDrag,
  snapRect,
  snapResizedRect,
} from './layer-geometry';

const START = { x: 100, y: 100, width: 200, height: 100 };
const CANVAS = { width: 1000, height: 800 };

describe('moveRect', () => {
  it('сдвигает прямоугольник, не меняя размер', () => {
    expect(moveRect(START, 15, -20)).toEqual({ x: 115, y: 80, width: 200, height: 100 });
  });
});

describe('resizeLayerRect без поворота', () => {
  it('двигает только ту сторону, за которую тянут', () => {
    expect(resizeLayerRect(START, 'e', 50, 0)).toEqual({ ...START, width: 250 });
    expect(resizeLayerRect(START, 'w', 20, 0)).toEqual({ x: 120, y: 100, width: 180, height: 100 });
    expect(resizeLayerRect(START, 'n', 0, -10)).toEqual({ x: 100, y: 90, width: 200, height: 110 });
    expect(resizeLayerRect(START, 's', 0, 30)).toEqual({ ...START, height: 130 });
    expect(resizeLayerRect(START, 'se', 10, -20)).toEqual({
      x: 100,
      y: 100,
      width: 210,
      height: 80,
    });
    expect(resizeLayerRect(START, 'nw', -10, -10)).toEqual({
      x: 90,
      y: 90,
      width: 210,
      height: 110,
    });
  });

  it('не даёт стороне схлопнуться', () => {
    expect(resizeLayerRect(START, 'e', -500, 0)).toEqual({ x: 100, y: 100, width: 4, height: 100 });
    expect(resizeLayerRect(START, 'w', 500, 0)).toEqual({ x: 296, y: 100, width: 4, height: 100 });
    expect(resizeLayerRect(START, 'n', 0, 500)).toEqual({ x: 100, y: 196, width: 200, height: 4 });
  });

  it('с сохранением пропорций масштабирует по стороне, изменившейся сильнее', () => {
    const square = { x: 100, y: 100, width: 100, height: 100 };
    expect(resizeLayerRect(square, 'se', 50, 0, { keepAspect: true })).toEqual({
      x: 100,
      y: 100,
      width: 150,
      height: 150,
    });
    // противоположный угол стоит на месте
    expect(
      resizeLayerRect({ x: 0, y: 0, width: 100, height: 50 }, 'nw', -20, -100, { keepAspect: true })
    ).toEqual({
      x: -200,
      y: -100,
      width: 300,
      height: 150,
    });
  });
});

describe('resizeLayerRect с поворотом', () => {
  it('движение мыши переводится в систему слоя, центр остаётся на месте', () => {
    // слой повёрнут на 90°: его правый ручка смотрит вниз, поэтому меняется от движения по вертикали
    const rotated = resizeLayerRect(START, 'e', 0, 50, { rotation: 90 });
    expect(rotated.x).toBeCloseTo(75, 6);
    expect(rotated.y).toBeCloseTo(100, 6);
    expect(rotated.width).toBeCloseTo(250, 6);
    expect(rotated.height).toBeCloseTo(100, 6);

    // то же движение по горизонтали на повернутый слой не влияет
    expect(resizeLayerRect(START, 'e', 50, 0, { rotation: 90 })).toEqual(START);
  });
});

describe('rotationFromDrag', () => {
  const center = { x: 0, y: 0 };

  it('поворот равен углу между начальным и текущим положением мыши', () => {
    expect(rotationFromDrag(center, { x: 10, y: 0 }, { x: 0, y: 10 }, 0, false)).toBeCloseTo(90, 6);
    expect(rotationFromDrag(center, { x: 10, y: 0 }, { x: 10, y: 0 }, 30, false)).toBeCloseTo(
      30,
      6
    );
  });

  it('с прилипанием угол кратен 15°; результат всегда в пределах 0..360', () => {
    const twenty = { x: Math.cos((20 * Math.PI) / 180), y: Math.sin((20 * Math.PI) / 180) };
    expect(rotationFromDrag(center, { x: 1, y: 0 }, twenty, 0, true)).toBe(15);
    expect(rotationFromDrag(center, { x: 1, y: 0 }, { x: -1, y: 0 }, 270, false)).toBeCloseTo(
      90,
      6
    );
  });
});

describe('alignRect', () => {
  const rect = { x: 50, y: 60, width: 200, height: 100 };

  it('выравнивает по краям и середине холста', () => {
    expect(alignRect(rect, CANVAS, 'left').x).toBe(0);
    expect(alignRect(rect, CANVAS, 'hcenter').x).toBe(400);
    expect(alignRect(rect, CANVAS, 'right').x).toBe(800);
    expect(alignRect(rect, CANVAS, 'top').y).toBe(0);
    expect(alignRect(rect, CANVAS, 'vcenter').y).toBe(350);
    expect(alignRect(rect, CANVAS, 'bottom').y).toBe(700);
  });
});

describe('clampLayerRect', () => {
  it('слой может выйти за холст частью, но не целиком и не стать огромным', () => {
    expect(clampLayerRect({ x: -5000, y: 10, width: 99999, height: 0 }, CANVAS)).toEqual({
      x: -1000,
      y: 10,
      width: 2000,
      height: 1,
    });
  });
});

describe('snapRect', () => {
  const targets = { x: [0, 500, 1000], y: [0, 400, 800] };

  it('подтягивает ближайший край или середину слоя к линии-цели', () => {
    const left = snapRect({ x: 5, y: 150, width: 100, height: 100 }, targets, 8);
    expect(left.rect).toEqual({ x: 0, y: 150, width: 100, height: 100 });
    expect(left.guides).toEqual({ x: [0], y: [] });

    const both = snapRect({ x: 450, y: 397, width: 100, height: 100 }, targets, 8);
    expect(both.rect).toEqual({ x: 450, y: 400, width: 100, height: 100 });
    expect(both.guides).toEqual({ x: [500], y: [400] });
  });

  it('не двигает слой дальше порога', () => {
    expect(snapRect({ x: 80, y: 100, width: 100, height: 100 }, targets, 8)).toEqual({
      rect: { x: 80, y: 100, width: 100, height: 100 },
      guides: { x: [], y: [] },
    });
  });
});

describe('snapResizedRect', () => {
  it('подтягивает двигающуюся сторону, не трогая противоположную', () => {
    const result = snapResizedRect(
      START,
      { x: 100, y: 100, width: 392, height: 100 },
      'e',
      { x: [500], y: [] },
      12
    );
    expect(result.rect).toEqual({ x: 100, y: 100, width: 400, height: 100 });
    expect(result.guides.x).toEqual([500]);

    const top = snapResizedRect(
      START,
      { x: 100, y: 97, width: 200, height: 103 },
      'n',
      { x: [], y: [100] },
      5
    );
    expect(top.rect).toEqual({ x: 100, y: 100, width: 200, height: 100 });
    expect(top.guides.y).toEqual([100]);
  });
});

describe('buildSnapTargets', () => {
  it('даёт края и середину холста и остальных видимых слоёв', () => {
    const document = createEmptyDocument(CANVAS);
    const shape = {
      ...createLayer('shape', CANVAS),
      id: 'shape',
      x: 100,
      y: 100,
      width: 200,
      height: 100,
    };
    const hidden = {
      ...createLayer('shape', CANVAS),
      id: 'hidden',
      visible: false,
      x: 700,
      y: 700,
      width: 10,
      height: 10,
    };
    document.layers = [document.layers[0], shape, hidden];

    const targets = buildSnapTargets(CANVAS, document.layers, document.layers[0].id);

    expect(targets.x).toEqual([0, 500, 1000, 100, 200, 300]);
    expect(targets.y).toEqual([0, 400, 800, 100, 150, 200]);
  });
});
