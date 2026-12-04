import {
  createColorRule,
  createDefaultPhotoWindow,
  createImageZone,
  createTextZone,
  getTemplateFontFamilies,
  normalizePhotoTemplateConfig,
} from './photo-template-config';
import { createPskPresetConfig } from './photo-template-psk-preset';

const IMAGE = { url: '/uploads/photo-template/a.png', width: 1000, height: 2000 };

describe('normalizePhotoTemplateConfig', () => {
  it('макет без адреса или размеров — null', () => {
    expect(normalizePhotoTemplateConfig(null)).toBeNull();
    expect(normalizePhotoTemplateConfig([])).toBeNull();
    expect(normalizePhotoTemplateConfig({ image: { width: 100, height: 100 } })).toBeNull();
    expect(
      normalizePhotoTemplateConfig({ image: { url: '/a.png', width: 0, height: 100 } })
    ).toBeNull();
  });

  it('проставляет значения по умолчанию минимальному конфигу', () => {
    expect(normalizePhotoTemplateConfig({ image: IMAGE })).toEqual({
      version: 1,
      enabled: true,
      image: IMAGE,
      backgroundColor: '#ffffff',
      colorReplacements: [],
      photoWindow: { x: 100, y: 200, width: 800, height: 1600, fit: 'cover' },
      fonts: [],
      zones: [],
    });
  });

  it('окно не выходит за пределы макета; устаревшие радиус и отступ выбрасываются', () => {
    const config = normalizePhotoTemplateConfig({
      image: IMAGE,
      photoWindow: {
        x: -50,
        y: 100,
        width: 5000,
        height: 3000,
        radius: 9999,
        padding: -5,
        fit: 'contain',
      },
    });

    expect(config?.photoWindow).toEqual({
      x: 0,
      y: 100,
      width: 1000,
      height: 1900,
      fit: 'contain',
    });
  });

  it('выбрасывает битые зоны и файлы шрифтов', () => {
    const config = normalizePhotoTemplateConfig({
      image: IMAGE,
      zones: [
        {
          type: 'text',
          text: 'Заголовок',
          x: 10,
          y: 10,
          width: 300,
          height: 80,
          fontSize: 40,
          enabled: true,
        },
        { type: 'text', x: 10, y: 10, width: 0, height: 80 },
        { type: 'image', src: '/logo.png', x: 0, y: 0, width: 200, height: 200 },
        { type: 'unknown' },
        'мусор',
      ],
      fonts: [
        { family: 'Futura PT', url: '/uploads/photo-template/f.ttf', weight: 500 },
        { family: '' },
      ],
    });

    expect(config?.zones).toHaveLength(2);
    expect(config?.zones[0]).toMatchObject({
      type: 'text',
      text: 'Заголовок',
      enabled: true,
      fontSize: 40,
      fontFamily: 'Play',
      align: 'left',
      vAlign: 'middle',
    });
    expect(config?.zones[1]).toMatchObject({
      type: 'image',
      src: '/logo.png',
      enabled: false,
      fit: 'contain',
    });
    expect(config?.fonts).toEqual([
      {
        id: expect.any(String),
        family: 'Futura PT',
        weight: 500,
        style: 'normal',
        url: '/uploads/photo-template/f.ttf',
        fileName: '',
      },
    ]);
  });

  it('цвета приводятся к #rrggbb', () => {
    const config = normalizePhotoTemplateConfig({
      image: IMAGE,
      backgroundColor: '#ABC',
      colorReplacements: [{ from: 'fff', to: '#0000FF', tolerance: 500 }],
    });

    expect(config?.backgroundColor).toBe('#aabbcc');
    expect(config?.colorReplacements).toEqual([
      {
        id: expect.any(String),
        name: 'Цвет',
        from: '#ffffff',
        to: '#0000ff',
        tolerance: 100,
        enabled: true,
      },
    ]);
  });
});

describe('преднастройка ПСК', () => {
  it('проходит нормализацию без изменений', () => {
    const preset = createPskPresetConfig();

    expect(normalizePhotoTemplateConfig(JSON.parse(JSON.stringify(preset)))).toEqual(preset);
  });

  it('повторяет макет: окно на всю ширину в строках 174–3852, зоны выключены', () => {
    const preset = createPskPresetConfig();

    expect(preset.image).toEqual({
      url: '/images/photo-template/psk.png',
      width: 3024,
      height: 4032,
    });
    expect(preset.photoWindow).toEqual({ x: 0, y: 174, width: 3024, height: 3679, fit: 'cover' });
    expect(preset.zones.map((zone) => zone.id)).toEqual([
      'psk-title',
      'psk-phone',
      'psk-site',
      'psk-vk',
    ]);
    expect(preset.zones.every((zone) => zone.type === 'text' && !zone.enabled)).toBe(true);
    // зоны не должны заходить на логотип и на красную линию
    expect(preset.zones[0].x).toBeGreaterThan(570);
    expect(preset.zones.every((zone) => zone.y + zone.height < 4017)).toBe(true);
  });
});

describe('фабрики зон и правил', () => {
  it('новая зона лежит внутри макета', () => {
    const zone = createTextZone(IMAGE);

    expect(zone.x).toBeGreaterThan(0);
    expect(zone.x + zone.width).toBeLessThan(IMAGE.width);
    expect(zone.y).toBeGreaterThan(0);
    expect(zone.y + zone.height).toBeLessThan(IMAGE.height);
    expect(zone.enabled).toBe(true);
    expect(zone.fontSize).toBeGreaterThanOrEqual(8);
  });

  it('новая картинка без источника', () => {
    expect(createImageZone(IMAGE)).toMatchObject({
      type: 'image',
      src: null,
      enabled: true,
      fit: 'contain',
    });
  });

  it('новое правило замены цвета', () => {
    expect(createColorRule()).toEqual({
      id: expect.stringMatching(/^color-/),
      name: 'Цвет',
      from: '#000000',
      to: '#000000',
      tolerance: 50,
      enabled: true,
    });
  });

  it('окно по умолчанию — 80% макета по центру', () => {
    expect(createDefaultPhotoWindow(IMAGE)).toEqual({
      x: 100,
      y: 200,
      width: 800,
      height: 1600,
      fit: 'cover',
    });
  });

  it('шрифты для текста: загруженные в шаблон + шрифты сайта, без повторов', () => {
    expect(
      getTemplateFontFamilies({
        fonts: [
          {
            id: 'a',
            family: 'Futura PT',
            weight: 400,
            style: 'normal',
            url: '/a.ttf',
            fileName: 'a.ttf',
          },
          {
            id: 'b',
            family: 'Play',
            weight: 700,
            style: 'normal',
            url: '/b.ttf',
            fileName: 'b.ttf',
          },
        ],
      })
    ).toEqual(['Futura PT', 'Play', 'Oswald']);
  });
});
