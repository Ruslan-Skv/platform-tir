import {
  bitmapScaleFor,
  clampZoom,
  isCustomZoomValue,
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
