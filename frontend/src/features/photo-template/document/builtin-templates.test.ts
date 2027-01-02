import { isPskPresetDocument } from '../lib/photo-template-psk-preset';
import {
  BUILTIN_TEMPLATES,
  LEGACY_BRAND_PRESET,
  PSK_BUILTIN_TEMPLATE,
  getFallbackFrame,
} from './builtin-templates';
import { isLayeredDocument, normalizeAnyDocument, toEditableDocument } from './dispatch';

describe('встроенные заготовки', () => {
  it('у каждой заготовки уникальные id и названия', () => {
    const ids = BUILTIN_TEMPLATES.map((item) => item.id);
    const names = BUILTIN_TEMPLATES.map((item) => item.name);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(names).size).toBe(names.length);
  });

  it('каждая заготовка читается как документ и открывается в редакторе', () => {
    expect(BUILTIN_TEMPLATES.length).toBeGreaterThan(0);
    for (const item of BUILTIN_TEMPLATES) {
      const document = normalizeAnyDocument(item.document);
      expect(document).not.toBeNull();
      const editable = toEditableDocument(document!);
      expect(editable.version).toBe(2);
      expect(editable.layers.filter((layer) => layer.type === 'photo')).toHaveLength(1);
      expect(editable.layers[0].type).toBe('photo');
      // адреса картинок ссылаются на реальные файлы — иначе заготовка не соберётся в браузере
      for (const layer of editable.layers) {
        if (layer.type === 'picture') expect(layer.src).not.toBe('');
        if (layer.type === 'icon') expect(layer.iconId).not.toBe('');
      }
    }
  });

  it('после нормализации ни один слой не теряется', () => {
    const layered = BUILTIN_TEMPLATES.filter((item) => isLayeredDocument(item.document));
    expect(layered.length).toBeGreaterThan(0);
    for (const item of layered) {
      const normalized = normalizeAnyDocument(item.document)!;
      expect(normalized.layers).toHaveLength(item.document.layers.length);
    }
  });

  it('все слои заготовок лежат в пределах холста', () => {
    for (const item of BUILTIN_TEMPLATES) {
      if (!isLayeredDocument(item.document)) continue;
      const { width, height } = item.document.canvas;
      for (const layer of item.document.layers) {
        expect(layer.x).toBeGreaterThanOrEqual(0);
        expect(layer.y).toBeGreaterThanOrEqual(0);
        expect(layer.x + layer.width).toBeLessThanOrEqual(width);
        expect(layer.y + layer.height).toBeLessThanOrEqual(height);
      }
    }
  });
});

describe('запасная рамка и чужой бренд', () => {
  it('экземпляру с пресетом «tir» — фирменный макет ПСК', () => {
    const frame = getFallbackFrame(LEGACY_BRAND_PRESET);

    expect(frame.name).toBe('Фирменный макет ПСК');
    expect(isPskPresetDocument(frame.document)).toBe(true);
  });

  it('остальным — нейтральная светлая рамка', () => {
    const frame = getFallbackFrame('');

    expect(frame.name).toBe('Светлая рамка');
    expect(isPskPresetDocument(frame.document)).toBe(false);
    const editable = toEditableDocument(normalizeAnyDocument(frame.document)!);
    expect(editable.layers.filter((layer) => layer.type === 'photo')).toHaveLength(1);
  });

  it('в общих заготовках нет чужих контактов и фирменного макета', () => {
    const serialized = JSON.stringify(BUILTIN_TEMPLATES);

    expect(BUILTIN_TEMPLATES.map((item) => item.id)).not.toContain(PSK_BUILTIN_TEMPLATE.id);
    expect(serialized).not.toContain('60-12-70');
    expect(serialized.toLowerCase()).not.toContain('psk');
  });
});
