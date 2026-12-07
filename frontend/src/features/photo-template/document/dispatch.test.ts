import { createPskPresetConfig } from '../lib/photo-template-psk-preset';
import {
  isLayeredDocument,
  normalizeAnyDocument,
  templateCanvasSize,
  templateDefaultFit,
  templatePhotoArea,
  toEditableDocument,
} from './dispatch';
import { createEmptyDocument } from './template-document';

const SIZE = { width: 1000, height: 800 };

describe('normalizeAnyDocument', () => {
  it('разбирает документ по версии: слои — в формат слоёв, остальное — в прежний конфиг', () => {
    const layered = normalizeAnyDocument({ version: 2, canvas: SIZE, layers: [] });
    const legacy = normalizeAnyDocument(createPskPresetConfig());

    expect(isLayeredDocument(layered)).toBe(true);
    expect(isLayeredDocument(legacy)).toBe(false);
    expect(normalizeAnyDocument({ image: { url: '' } })).toBeNull();
  });

  it('старый документ без поля version тоже считается прежним конфигом', () => {
    const withoutVersion: Record<string, unknown> = { ...createPskPresetConfig() };
    delete withoutVersion.version;
    expect(isLayeredDocument(normalizeAnyDocument(withoutVersion))).toBe(false);
  });
});

describe('место под фото', () => {
  it('в прежнем макете снимок занимает весь кадр, в слоях — прямоугольник слоя «Фото»', () => {
    expect(templatePhotoArea(createPskPresetConfig())).toEqual({
      x: 0,
      y: 0,
      width: 3024,
      height: 4032,
    });

    const document = createEmptyDocument(SIZE);
    document.layers[0] = { ...document.layers[0], x: 100, y: 50, width: 800, height: 600 };
    expect(templatePhotoArea(document)).toEqual({ x: 100, y: 50, width: 800, height: 600 });
  });

  it('размер холста берётся из макета или из настроек слоёв', () => {
    expect(templateCanvasSize(createPskPresetConfig())).toEqual({ width: 3024, height: 4032 });
    expect(templateCanvasSize(createEmptyDocument(SIZE))).toEqual(SIZE);
  });

  it('способ вписывания по умолчанию — из окна прежнего макета или из слоя «Фото»', () => {
    const legacy = createPskPresetConfig();
    legacy.photoWindow.fit = 'contain';
    expect(templateDefaultFit(legacy)).toBe('contain');

    const document = createEmptyDocument(SIZE);
    document.layers[0] = { ...document.layers[0], fit: 'contain' };
    expect(templateDefaultFit(document)).toBe('contain');
  });
});

describe('toEditableDocument', () => {
  it('документ слоёв возвращается как есть, прежний — переводится в слои', () => {
    const layered = createEmptyDocument(SIZE);
    expect(toEditableDocument(layered)).toBe(layered);

    const converted = toEditableDocument(createPskPresetConfig());
    expect(converted.version).toBe(2);
    expect(converted.layers[0].type).toBe('photo');
    expect(converted.layers[1].type).toBe('picture');
  });
});
