import type { TemplateFont } from '../lib/photo-template.types';
import {
  fontFamilyOptions,
  fontWeightOptions,
  guessFontMeta,
  toPresetTemplateFont,
} from './font-sources';

const file = (
  family: string,
  weight: number,
  style: 'normal' | 'italic' = 'normal'
): TemplateFont => ({
  id: `${family}-${weight}-${style}`,
  family,
  weight,
  style,
  url: `/fonts/${family}.woff2`,
  fileName: `${family}.woff2`,
});

describe('fontFamilyOptions', () => {
  it('семейства сайта доступны всегда, загруженные добавляются без повторов', () => {
    const families = fontFamilyOptions([
      file('Futura PT', 500),
      file('Montserrat', 700),
      file('Montserrat', 400),
    ]);
    expect(families).toEqual(
      expect.arrayContaining(['Play', 'Oswald', 'Great Vibes', 'Futura PT', 'Montserrat'])
    );
    expect(families.filter((family) => family === 'Montserrat')).toHaveLength(1);
  });
});

describe('fontWeightOptions', () => {
  it('у семейств сайта — обычный и жирный, у файлов — те начертания, что есть', () => {
    expect(fontWeightOptions('Play', [])).toEqual([
      { weight: 400, style: 'normal' },
      { weight: 700, style: 'normal' },
    ]);
    expect(
      fontWeightOptions('Montserrat', [
        file('Montserrat', 400),
        file('Montserrat', 700),
        file('Montserrat', 400, 'italic'),
      ])
    ).toEqual([
      { weight: 400, style: 'normal' },
      { weight: 400, style: 'italic' },
      { weight: 700, style: 'normal' },
    ]);
  });
});

describe('toPresetTemplateFont', () => {
  it('файл встроенной библиотеки получает адрес от корня сайта, имя файла и диапазон символов', () => {
    expect(
      toPresetTemplateFont({
        family: 'Montserrat',
        weight: 700,
        style: 'italic',
        unicodeRange: 'U+0400-045F',
        file: '/fonts/photo-templates/montserrat/montserrat-700i-cyrillic.woff2',
      })
    ).toEqual({
      id: 'preset:/fonts/photo-templates/montserrat/montserrat-700i-cyrillic.woff2',
      family: 'Montserrat',
      weight: 700,
      style: 'italic',
      url: '/fonts/photo-templates/montserrat/montserrat-700i-cyrillic.woff2',
      fileName: 'montserrat-700i-cyrillic.woff2',
      unicodeRange: 'U+0400-045F',
    });
  });
});

describe('guessFontMeta', () => {
  it('семейство и насыщенность — по словам имени файла', () => {
    expect(guessFontMeta('Montserrat-Bold.ttf')).toEqual({
      family: 'Montserrat',
      weight: 700,
      style: 'normal',
    });
    expect(guessFontMeta('RobotoSlab-Regular.ttf')).toEqual({
      family: 'Roboto Slab',
      weight: 400,
      style: 'normal',
    });
  });

  it('насыщенность числом и курсив', () => {
    expect(guessFontMeta('Roboto-700-Italic.woff2')).toEqual({
      family: 'Roboto',
      weight: 700,
      style: 'italic',
    });
    expect(guessFontMeta('font_500.woff')).toEqual({
      family: 'font',
      weight: 500,
      style: 'normal',
    });
  });

  it('составные слова насыщенности не оставляют обрезков в названии', () => {
    expect(guessFontMeta('circe-extra-light.woff')).toEqual({
      family: 'circe',
      weight: 200,
      style: 'normal',
    });
    expect(guessFontMeta('FuturaPT-SemiBold.otf')).toEqual({
      family: 'Futura PT',
      weight: 600,
      style: 'normal',
    });
    expect(guessFontMeta('Golos-ExtraBold.ttf')?.weight).toBe(800);
  });

  it('слитное имя разбирается по регистру, пустое получает запасное название', () => {
    expect(guessFontMeta('Montserrat-BoldItalic.woff2')).toEqual({
      family: 'Montserrat',
      weight: 700,
      style: 'italic',
    });
    expect(guessFontMeta('.ttf').family).toBe('Шрифт');
  });
});
