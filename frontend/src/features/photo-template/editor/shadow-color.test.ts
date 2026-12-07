import { parseShadowColor, toShadowColor } from './shadow-color';

describe('parseShadowColor', () => {
  it('разбирает rgba с запятыми', () => {
    expect(parseShadowColor('rgba(17, 24, 39, 0.18)')).toEqual({ color: '#111827', alpha: 0.18 });
  });

  it('разбирает rgb без прозрачности и современную запись через слэш', () => {
    expect(parseShadowColor('rgb(240, 45, 31)')).toEqual({ color: '#f02d1f', alpha: 1 });
    expect(parseShadowColor('rgb(0 0 0 / 0.5)')).toEqual({ color: '#000000', alpha: 0.5 });
  });

  it('нечитаемое значение даёт запасную тень', () => {
    expect(parseShadowColor('transparent')).toEqual({ color: '#000000', alpha: 0.35 });
  });
});

describe('toShadowColor', () => {
  it('собирает строку rgba с двумя знаками прозрачности', () => {
    expect(toShadowColor('#111827', 0.5)).toBe('rgba(17, 24, 39, 0.50)');
  });

  it('прозрачность удерживается в пределах 0..1, битый цвет — чёрный', () => {
    expect(toShadowColor('#ffffff', 2)).toBe('rgba(255, 255, 255, 1.00)');
    expect(toShadowColor('мусор', 0)).toBe('rgba(0, 0, 0, 0.00)');
  });

  it('разбор и сборка обратимы', () => {
    const source = 'rgba(12, 34, 56, 0.75)';
    const parsed = parseShadowColor(source);
    expect(parseShadowColor(toShadowColor(parsed.color, parsed.alpha))).toEqual(parsed);
  });
});
