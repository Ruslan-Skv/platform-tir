import { createPskPresetConfig } from '../lib/photo-template-psk-preset';
import { convertLegacyConfig } from './legacy-convert';
import { normalizeTemplateDocument } from './template-document';
import type { PhotoLayer, PictureLayer, ShapeLayer, TextLayer } from './types';

type LegacyZones = ReturnType<typeof createPskPresetConfig>['zones'];

const configWith = (zones: LegacyZones) => {
  const config = createPskPresetConfig();
  return { ...config, zones };
};

describe('convertLegacyConfig', () => {
  it('макет ПСК: снимок на весь холст под слоем-макетом с его заменами цветов', () => {
    const config = createPskPresetConfig();
    const document = convertLegacyConfig(config);

    expect(document.version).toBe(2);
    expect(document.canvas).toEqual({
      width: 3024,
      height: 4032,
      background: { type: 'color', color: '#ffffff' },
    });
    expect(document.layers.map((layer) => layer.type).slice(0, 2)).toEqual(['photo', 'picture']);

    const photo = document.layers[0] as PhotoLayer;
    expect(photo).toMatchObject({ x: 0, y: 0, width: 3024, height: 4032, fit: 'cover' });

    const layout = document.layers[1] as PictureLayer;
    expect(layout.src).toBe(config.image.url);
    expect(layout.colorReplacements).toEqual(config.colorReplacements);
    expect(layout.backdrop).toEqual({ type: 'none' });
  });

  it('текстовые зоны становятся слоями с тем же текстом и подложкой «как вокруг»; выключенные остаются скрытыми', () => {
    const config = createPskPresetConfig();
    const texts = convertLegacyConfig(config).layers.filter(
      (layer): layer is TextLayer => layer.type === 'text'
    );
    const zone = config.zones.find((item) => item.id === 'psk-phone');
    if (!zone || zone.type !== 'text') throw new Error('в преднастройке нет зоны psk-phone');

    expect(texts.map((layer) => layer.id)).toEqual([
      'psk-title',
      'psk-phone',
      'psk-site',
      'psk-vk',
    ]);
    expect(texts.find((layer) => layer.id === 'psk-phone')).toMatchObject({
      name: zone.name,
      visible: false,
      text: zone.text,
      fontFamily: zone.fontFamily,
      fontSize: zone.fontSize,
      x: zone.x,
      y: zone.y,
      width: zone.width,
      height: zone.height,
      backdrop: { type: 'match' },
    });
  });

  it('своя подложка зоны становится подложкой цветом', () => {
    const config = configWith(
      createPskPresetConfig().zones.map((zone) =>
        zone.id === 'psk-title' && zone.type === 'text' ? { ...zone, cover: '#112233' } : zone
      )
    );

    const title = convertLegacyConfig(config).layers.find((layer) => layer.id === 'psk-title');
    expect((title as TextLayer).backdrop).toEqual({ type: 'color', color: '#112233' });
  });

  it('картинка-зона распадается на чистящую подложку над макетом и картинку выше текстов', () => {
    const config = configWith([
      ...createPskPresetConfig().zones,
      {
        id: 'logo',
        type: 'image',
        name: 'Логотип',
        enabled: true,
        x: 100,
        y: 100,
        width: 300,
        height: 200,
        cover: null,
        src: '/uploads/photo-template/logo.png',
        fit: 'contain',
      },
      {
        id: 'stamp',
        type: 'image',
        name: 'Печать',
        enabled: false,
        x: 500,
        y: 500,
        width: 300,
        height: 200,
        cover: '#ffffff',
        src: null,
        fit: 'cover',
      },
    ]);

    const layers = convertLegacyConfig(config).layers;
    const ids = layers.map((layer) => layer.id);
    const at = (id: string) => ids.indexOf(id);

    // между подложками и макетом нет других картинок — чистят именно макет
    expect(at('logo')).toBeGreaterThan(at('layout'));
    expect(at('stamp')).toBeGreaterThan(at('layout'));
    expect(at('logo')).toBeLessThan(at('logo-picture'));
    expect(at('stamp')).toBeLessThan(at('logo-picture'));
    expect(at('logo-picture')).toBeGreaterThan(at('psk-vk'));
    // картинки-зоны без файла — только подложка
    expect(ids).not.toContain('stamp-picture');

    const cover = layers.find((layer) => layer.id === 'logo') as ShapeLayer;
    expect(cover).toMatchObject({
      type: 'shape',
      fill: { type: 'none' },
      visible: true,
      backdrop: { type: 'match' },
    });
    const picture = layers.find((layer) => layer.id === 'logo-picture') as PictureLayer;
    expect(picture).toMatchObject({
      type: 'picture',
      name: 'Логотип',
      visible: true,
      src: '/uploads/photo-template/logo.png',
      fit: 'contain',
      backdrop: { type: 'none' },
    });
    const stamp = layers.find((layer) => layer.id === 'stamp') as ShapeLayer;
    expect(stamp).toMatchObject({ visible: false, backdrop: { type: 'color', color: '#ffffff' } });
  });

  it('результат проходит нормализацию без потерь', () => {
    const document = convertLegacyConfig(createPskPresetConfig());
    expect(normalizeTemplateDocument(document)?.layers).toHaveLength(document.layers.length);
  });
});
