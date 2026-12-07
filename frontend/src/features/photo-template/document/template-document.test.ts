import {
  createEmptyDocument,
  createLayer,
  duplicateLayer,
  fitRectAspect,
  moveLayer,
  moveLayerTo,
  normalizeTemplateDocument,
  scaleDocumentToCanvas,
} from './template-document';
import type { PictureLayer, ShapeLayer, TemplateDocument, TextLayer } from './types';

const SIZE = { width: 3024, height: 4032 };

function withLayers(layers: TemplateDocument['layers']): TemplateDocument {
  return { ...createEmptyDocument(SIZE), layers };
}

const photo = () => createLayer('photo', SIZE);

describe('createEmptyDocument', () => {
  it('белый холст с местом под фото на весь кадр', () => {
    const document = createEmptyDocument(SIZE);

    expect(document.version).toBe(2);
    expect(document.canvas).toEqual({ ...SIZE, background: { type: 'color', color: '#ffffff' } });
    expect(document.layers).toHaveLength(1);
    expect(document.layers[0]).toMatchObject({ type: 'photo', x: 0, y: 0, ...SIZE, fit: 'cover' });
  });
});

describe('createLayer', () => {
  it('новые слои видимые, неповоротные, непрозрачные и по центру холста', () => {
    for (const type of ['text', 'picture', 'icon', 'shape'] as const) {
      const layer = createLayer(type, SIZE);
      const centerX = layer.x + layer.width / 2;
      const centerY = layer.y + layer.height / 2;
      expect(layer.type).toBe(type);
      expect(layer.visible).toBe(true);
      expect(layer.locked).toBe(false);
      expect(layer.rotation).toBe(0);
      expect(layer.opacity).toBe(1);
      // округление размеров может сдвинуть центр на полпикселя
      expect(Math.abs(centerX - SIZE.width / 2)).toBeLessThanOrEqual(1);
      expect(Math.abs(centerY - SIZE.height / 2)).toBeLessThanOrEqual(1);
    }
  });

  it('каждый новый слой получает уникальный id', () => {
    const first = createLayer('text', SIZE);
    const second = createLayer('text', SIZE);
    expect(first.id).not.toBe(second.id);
  });

  it('картинка и иконка — квадратные, у фигуры заливка цветом', () => {
    const picture = createLayer('picture', SIZE) as PictureLayer;
    const icon = createLayer('icon', SIZE);
    const shape = createLayer('shape', SIZE) as ShapeLayer;
    expect(picture.width).toBe(picture.height);
    expect(picture.src).toBe('');
    expect(icon.width).toBe(icon.height);
    expect(shape.fill).toEqual({ type: 'color', color: '#111111' });
  });
});

describe('normalizeTemplateDocument', () => {
  it('это не документ слоёв — null', () => {
    expect(normalizeTemplateDocument(null)).toBeNull();
    expect(normalizeTemplateDocument({ version: 1, image: {} })).toBeNull();
    expect(
      normalizeTemplateDocument({ version: 2, canvas: { width: 0, height: 10 }, layers: [] })
    ).toBeNull();
  });

  it('добавляет место под фото, если его нет, и оставляет первое из нескольких', () => {
    const withoutPhoto = normalizeTemplateDocument({
      version: 2,
      canvas: SIZE,
      layers: [{ type: 'text', text: 'Подпись' }],
    });
    expect(withoutPhoto?.layers[0]).toMatchObject({ type: 'photo', ...SIZE });

    const twoPhotos = normalizeTemplateDocument({
      version: 2,
      canvas: SIZE,
      layers: [
        { id: 'a', type: 'photo', x: 0, y: 0, width: 10, height: 10 },
        { id: 'b', type: 'photo', x: 0, y: 0, width: 20, height: 20 },
      ],
    });
    expect(twoPhotos?.layers.map((layer) => layer.id)).toEqual(['a']);
  });

  it('выбрасывает битые слои: неизвестный тип, нулевой размер, целиком за холстом, картинку без файла', () => {
    const document = normalizeTemplateDocument({
      version: 2,
      canvas: SIZE,
      layers: [
        { id: 'unknown', type: 'sticker' },
        { id: 'zero', type: 'shape', width: 0, height: 10 },
        { id: 'outside', type: 'shape', x: 5000, y: 0, width: 10, height: 10 },
        { id: 'nopicture', type: 'picture', src: '' },
        { id: 'fine', type: 'shape', x: 10, y: 10, width: 10, height: 10 },
      ],
    });

    // место под фото, добавленное при нормализации, встаёт в самый низ
    expect(document?.layers).toHaveLength(2);
    expect(document?.layers[0].type).toBe('photo');
    expect(document?.layers[1].id).toBe('fine');
  });

  it('обрезает числа и подставляет значения по умолчанию', () => {
    const document = normalizeTemplateDocument({
      version: 2,
      canvas: {
        width: 1000,
        height: 500,
        background: { type: 'gradient', from: 'red', to: '#00ff00', angle: 'x' },
      },
      layers: [
        {
          id: 'text',
          type: 'text',
          x: 10,
          y: 20,
          width: 200,
          height: 50,
          opacity: 7,
          rotation: 'nope',
          fontWeight: 5000,
          lineHeight: -3,
          color: 'not-a-color',
          align: 'diagonal',
          backdrop: { type: 'weird' },
          stroke: { color: '#123456', width: -5 },
          blend: 'luminosity',
        },
      ],
    });
    const text = document?.layers.find((layer) => layer.id === 'text') as TextLayer;

    // «red» — не HEX, берётся запасной цвет; испорченный угол градиента — 90°
    expect(document?.canvas.background).toEqual({
      type: 'gradient',
      from: '#ffffff',
      to: '#00ff00',
      angle: 90,
    });
    expect(text.opacity).toBe(1);
    expect(text.rotation).toBe(0);
    expect(text.fontWeight).toBe(900);
    expect(text.lineHeight).toBe(0.5);
    expect(text.color).toBe('#000000');
    expect(text.align).toBe('left');
    expect(text.backdrop).toEqual({ type: 'none' });
    expect(text.stroke).toBeNull();
    expect(text.blend).toBe('normal');
  });

  it('место под фото всегда видимое и незаблокированное', () => {
    const document = normalizeTemplateDocument({
      version: 2,
      canvas: SIZE,
      layers: [{ type: 'photo', visible: false, locked: true, fit: 'contain' }],
    });
    expect(document?.layers[0]).toMatchObject({ visible: true, locked: false, fit: 'contain' });
  });
});

describe('scaleDocumentToCanvas', () => {
  it('масштабирует слои пропорционально и держит их по центру нового холста', () => {
    const document = withLayers([
      photo(),
      {
        ...(createLayer('shape', SIZE) as ShapeLayer),
        id: 'shape',
        x: 302.4,
        y: 403.2,
        width: 604.8,
        height: 403.2,
        cornerRadius: 10,
        stroke: { color: '#000000', width: 8 },
      },
      {
        ...(createLayer('text', SIZE) as TextLayer),
        id: 'text',
        x: 302.4,
        y: 403.2,
        width: 604.8,
        height: 403.2,
        fontSize: 100,
        letterSpacing: 10,
      },
    ]);

    const scaled = scaleDocumentToCanvas(document, 1512, 2016);
    const shape = scaled.layers[1] as ShapeLayer;
    const text = scaled.layers[2] as TextLayer;

    expect(scaled.canvas).toMatchObject({ width: 1512, height: 2016 });
    expect(shape).toMatchObject({
      x: 151.2,
      y: 201.6,
      width: 302.4,
      height: 201.6,
      cornerRadius: 5,
    });
    expect(shape.stroke).toEqual({ color: '#000000', width: 4 });
    expect(text).toMatchObject({ fontSize: 50, letterSpacing: 5 });
    expect(scaled.layers[0]).toMatchObject({ width: 1512, height: 2016 });
  });

  it('не даёт холсту стать меньше и больше допустимого', () => {
    const tiny = scaleDocumentToCanvas(createEmptyDocument(SIZE), 10, 10);
    const huge = scaleDocumentToCanvas(createEmptyDocument(SIZE), 99999, 99999);
    expect(tiny.canvas).toMatchObject({ width: 256, height: 256 });
    expect(huge.canvas).toMatchObject({ width: 6096, height: 6096 });
  });
});

describe('порядок слоёв', () => {
  const layers = withLayers([
    photo(),
    { ...createLayer('shape', SIZE), id: 'a' },
    { ...createLayer('shape', SIZE), id: 'b' },
  ]).layers;

  it('moveLayer меняет слой местами с соседним и не выходит за границы списка', () => {
    const ids = layers.map((layer) => layer.id);
    expect(moveLayer(layers, 'a', 1).map((layer) => layer.id)).toEqual([ids[0], 'b', 'a']);
    expect(moveLayer(layers, 'a', -1).map((layer) => layer.id)).toEqual(['a', ids[0], 'b']);
    // фото внизу списка — ниже уже некуда
    expect(moveLayer(layers, ids[0], -1)).toEqual(layers);
    expect(moveLayer(layers, 'b', 1)).toEqual(layers);
  });

  it('moveLayerTo переставляет слой на указанное место', () => {
    const ids = layers.map((layer) => layer.id);
    expect(moveLayerTo(layers, 'b', 0).map((layer) => layer.id)).toEqual([ids[2], ids[0], ids[1]]);
    expect(moveLayerTo(layers, 'a', 99).map((layer) => layer.id)).toEqual([ids[0], ids[2], ids[1]]);
  });

  it('duplicateLayer даёт копию с новым id со сдвигом', () => {
    const layer = { ...createLayer('text', SIZE), id: 'text', x: 100, y: 100 } as TextLayer;
    const copy = duplicateLayer(layer, SIZE);
    expect(copy.id).not.toBe('text');
    expect(copy.name).toBe('Текст (копия)');
    expect(copy.x).toBeGreaterThan(100);
    expect(copy.y).toBeGreaterThan(100);
    expect(copy.text).toBe(layer.text);
  });
});

describe('fitRectAspect', () => {
  it('вписывает пропорции в рамку, сохраняя центр', () => {
    const fitted = fitRectAspect({ x: 0, y: 0, width: 400, height: 200 }, 1);
    expect(fitted).toEqual({ x: 100, y: 0, width: 200, height: 200 });

    const wide = fitRectAspect({ x: 0, y: 0, width: 100, height: 300 }, 2);
    expect(wide).toEqual({ x: 0, y: 125, width: 100, height: 50 });
  });
});
