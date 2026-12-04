import {
  applyColorReplacements,
  compileColorReplacements,
  isEffectiveColorRule,
} from './color-replacement';
import { createColorRule } from './photo-template-config';

function recolor(
  pixel: [number, number, number],
  alpha: number,
  ...rules: Parameters<typeof compileColorReplacements>[0]
) {
  const data = new Uint8ClampedArray([pixel[0], pixel[1], pixel[2], alpha]);
  const changed = applyColorReplacements(data, compileColorReplacements(rules));
  return { rgb: [data[0], data[1], data[2]] as [number, number, number], alpha: data[3], changed };
}

describe('замена нейтрального цвета (фон)', () => {
  const whiteToNavy = createColorRule({ from: '#ffffff', to: '#000080', tolerance: 50 });

  it('белый фон становится новым цветом, альфа не трогается', () => {
    // фон макета ПСК: почти белый с альфой 171
    const result = recolor([255, 255, 252], 171, whiteToNavy);

    expect(result.rgb).toEqual([0, 0, 128]);
    expect(result.alpha).toBe(171);
    expect(result.changed).toBe(1);
  });

  it('чёрный текст не меняется', () => {
    expect(recolor([0, 0, 0], 255, whiteToNavy).rgb).toEqual([0, 0, 0]);
    expect(recolor([17, 17, 17], 200, whiteToNavy).rgb).toEqual([17, 17, 17]);
  });

  it('край текста сохраняет сглаживание: полсером-полчёрного → полсинего-полчёрного', () => {
    // 50% белого + 50% чёрного
    const result = recolor([128, 128, 128], 255, whiteToNavy);

    expect(result.rgb[0]).toBe(0);
    expect(result.rgb[1]).toBe(0);
    expect(result.rgb[2]).toBeGreaterThan(40);
    expect(result.rgb[2]).toBeLessThan(90);
  });

  it('красный логотип не задевается белой заменой', () => {
    expect(recolor([240, 45, 31], 255, whiteToNavy).rgb).toEqual([240, 45, 31]);
  });

  it('при нулевом допуске меняется только почти точный цвет', () => {
    const strict = createColorRule({ from: '#ffffff', to: '#000080', tolerance: 0 });

    expect(recolor([254, 254, 254], 255, strict).rgb).toEqual([0, 0, 128]);
    expect(recolor([128, 128, 128], 255, strict).rgb).toEqual([128, 128, 128]);
  });
});

describe('замена цветного цвета (акцент)', () => {
  const redToBlue = createColorRule({ from: '#f02d1f', to: '#1987c9', tolerance: 50 });
  const isBlueish = ([r, g, b]: [number, number, number]) => b > r + 60 && b > g;

  it('все оттенки фирменного красного становятся синими: логотип, иконки, линия', () => {
    const variants: Array<[number, number, number]> = [
      [240, 45, 31], // логотип
      [255, 67, 46], // иконка телефона
      [190, 55, 47], // глобус
      [203, 44, 29], // ВК
      [199, 61, 45], // нижняя линия
    ];

    for (const variant of variants) {
      expect(isBlueish(recolor(variant, 255, redToBlue).rgb)).toBe(true);
    }
  });

  it('исходный цвет переходит ровно в новый', () => {
    expect(recolor([240, 45, 31], 255, redToBlue).rgb).toEqual([25, 135, 201]);
  });

  it('сглаженный край остаётся светлее ядра', () => {
    // 50% логотипа + 50% белого
    const edge = recolor([248, 150, 143], 255, redToBlue).rgb;

    expect(isBlueish(edge)).toBe(true);
    expect(edge[0] + edge[1] + edge[2]).toBeGreaterThan(25 + 135 + 201);
  });

  it('оранжевый, розовый, белый и серый не задеваются', () => {
    expect(recolor([255, 165, 0], 255, redToBlue).rgb).toEqual([255, 165, 0]);
    expect(recolor([255, 100, 150], 255, redToBlue).rgb).toEqual([255, 100, 150]);
    expect(recolor([255, 255, 252], 171, redToBlue).rgb).toEqual([255, 255, 252]);
    expect(recolor([128, 128, 128], 255, redToBlue).rgb).toEqual([128, 128, 128]);
  });

  it('при нулевом допуске меняется только точный тон', () => {
    const strict = createColorRule({ from: '#f02d1f', to: '#1987c9', tolerance: 0 });

    expect(recolor([240, 45, 31], 255, strict).rgb).toEqual([25, 135, 201]);
    expect(recolor([199, 61, 45], 255, strict).rgb).toEqual([199, 61, 45]);
  });
});

describe('правила без видимого эффекта', () => {
  it('одинаковые цвета и выключенные правила не компилируются', () => {
    expect(compileColorReplacements([createColorRule({ from: '#ffffff', to: '#FFFFFF' })])).toEqual(
      []
    );
    expect(
      compileColorReplacements([
        createColorRule({ from: '#ffffff', to: '#000000', enabled: false }),
      ])
    ).toEqual([]);
  });

  it('isEffectiveColorRule различает рабочие и пустые правила', () => {
    expect(isEffectiveColorRule(createColorRule({ from: '#ffffff', to: '#ffffff' }))).toBe(false);
    expect(isEffectiveColorRule(createColorRule({ from: '#fff', to: '#000000' }))).toBe(true);
    expect(isEffectiveColorRule(createColorRule({ from: 'red', to: '#000000' }))).toBe(false);
  });

  it('прозрачные пиксели пропускаются', () => {
    const result = recolor([255, 255, 255], 0, createColorRule({ from: '#ffffff', to: '#000000' }));

    expect(result.changed).toBe(0);
    expect(result.rgb).toEqual([255, 255, 255]);
  });
});
