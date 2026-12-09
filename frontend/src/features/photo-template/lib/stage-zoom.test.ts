import {
  bitmapScaleFor,
  clampZoom,
  glideZoom,
  isCustomZoomValue,
  isGlideStep,
  isWheelNotch,
  parseZoomPercent,
  stepZoom,
  wheelZoomFactor,
  zoomPercent,
  zoomSelectValue,
} from './stage-zoom';

describe('stage-zoom', () => {
  it('ограничивает масштаб и убирает накопленную погрешность умножений', () => {
    expect(clampZoom(100)).toBe(8);
    expect(clampZoom(0.0001)).toBe(0.05);
    expect(clampZoom(0.1 + 0.2)).toBe(0.3);
    expect(clampZoom(Number.NaN)).toBe(1);
  });

  it('шаг умножает текущий масштаб и не выходит за пределы', () => {
    expect(stepZoom(1, 1.25)).toBe(1.25);
    expect(stepZoom(8, 1.25)).toBe(8);
    expect(stepZoom(0.05, 0.8)).toBe(0.05);
  });

  it('колесо: вверх приближает, вниз отдаляет, свободный ход не даёт скачков', () => {
    expect(wheelZoomFactor(-100)).toBeGreaterThan(1);
    expect(wheelZoomFactor(100)).toBeLessThan(1);
    expect(wheelZoomFactor(100)).toBeCloseTo(1 / wheelZoomFactor(-100), 10);
    expect(wheelZoomFactor(-100000)).toBe(wheelZoomFactor(-400));
  });

  it('деление колеса мыши меняет масштаб на 8% — не на пятую часть за один щелчок', () => {
    expect(wheelZoomFactor(-100)).toBeCloseTo(1.08, 10);
    expect(wheelZoomFactor(100)).toBeCloseTo(1 / 1.08, 10);
    // колесо, прокручивающее за щелчок больше строк, приближает пропорционально
    expect(wheelZoomFactor(-300)).toBeCloseTo(1.08 ** 3, 10);
    expect(wheelZoomFactor(-1200)).toBeCloseTo(1.08 ** 4, 10);
  });

  it('колесо в строках (Firefox) считается так же, как в пикселях', () => {
    expect(isWheelNotch(3, 1)).toBe(true);
    expect(wheelZoomFactor(-3, 1)).toBeCloseTo(wheelZoomFactor(-100), 10);
    expect(isWheelNotch(1, 1)).toBe(false);
  });

  it('щипок и тачпад — мелкие сдвиги: масштаб меняется пропорционально и остаётся плавным', () => {
    expect(isWheelNotch(-4)).toBe(false);
    expect(isWheelNotch(-49)).toBe(false);
    expect(isWheelNotch(-50)).toBe(true);
    expect(wheelZoomFactor(-10)).toBeCloseTo(Math.exp(0.02), 10);
    expect(wheelZoomFactor(-10)).toBeGreaterThan(1);
    // на границе деления пропорциональный шаг и фиксированный почти равны — рывка нет
    expect(wheelZoomFactor(-50) / wheelZoomFactor(-49)).toBeCloseTo(1, 1);
  });

  it('плавно меняются небольшие шаги, крупный скачок — сразу', () => {
    expect(isGlideStep(1.08)).toBe(true);
    expect(isGlideStep(1 / 1.1)).toBe(true);
    expect(isGlideStep(1.25)).toBe(true);
    expect(isGlideStep(2)).toBe(false);
    expect(isGlideStep(0.5)).toBe(false);
  });

  it('плавный переход идёт от начального значения к цели и останавливается на ней', () => {
    expect(glideZoom(0.2, 0.216, 0)).toBe(0.2);
    expect(glideZoom(0.2, 0.216, 1)).toBe(0.216);
    expect(glideZoom(0.2, 0.216, 5)).toBe(0.216);
    expect(glideZoom(0.2, 0.216, -1)).toBe(0.2);
    // монотонно: каждое следующее мгновение ближе к цели, без перелёта
    const steps = [0, 0.25, 0.5, 0.75, 1].map((progress) => glideZoom(0.2, 0.3, progress));
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(steps[0]).toBe(0.2);
    expect(steps[4]).toBe(0.3);
    // торможение к цели: за первую четверть времени пройдено больше, чем за последнюю
    expect(steps[1] - steps[0]).toBeGreaterThan(steps[4] - steps[3]);
    // отдаление — зеркально приближению: тот же путь в обратную сторону
    const back = [0, 0.5, 1].map((progress) => glideZoom(0.3, 0.2, progress));
    expect(back[0]).toBe(0.3);
    expect(back[2]).toBe(0.2);
    expect(back[1]).toBeLessThan(0.3);
    expect(back[1]).toBeGreaterThan(0.2);
  });

  it('точный процент читается целым, дробным и с запятой; не число — null', () => {
    expect(parseZoomPercent('35')).toBe(35);
    expect(parseZoomPercent(' 23,5 ')).toBe(23.5);
    expect(parseZoomPercent('150%')).toBe(150);
    expect(parseZoomPercent('abc')).toBeNull();
    expect(parseZoomPercent('')).toBeNull();
    expect(parseZoomPercent('0')).toBeNull();
    expect(parseZoomPercent('-50')).toBeNull();
  });

  it('список масштаба показывает готовый процент или произвольный', () => {
    expect(zoomSelectValue(0.5)).toBe('0.5');
    expect(zoomSelectValue(1)).toBe('1');
    expect(zoomSelectValue(0.5004)).toBe('0.5');
    expect(zoomSelectValue(0.37)).toBe('custom');
    expect(isCustomZoomValue('custom')).toBe(true);
    expect(isCustomZoomValue('0.5')).toBe(false);
    expect(zoomPercent(0.372)).toBe(37);
  });

  it('картинка холста рисуется не мельче масштаба на экране и только ступенями', () => {
    expect(bitmapScaleFor(0.01, 1)).toBe(0.05);
    expect(bitmapScaleFor(0.2, 1)).toBe(0.25);
    expect(bitmapScaleFor(0.25, 1)).toBe(0.25);
    expect(bitmapScaleFor(0.3, 1)).toBe(0.35);
    expect(bitmapScaleFor(0.5, 2)).toBe(1);
    expect(bitmapScaleFor(2, 2)).toBe(1);
  });
});
