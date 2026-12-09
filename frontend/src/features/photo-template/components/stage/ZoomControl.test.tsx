/** Масштаб в строке состояния: шаг кнопками, список готовых значений и поле точного процента. */
import { fireEvent, render, screen } from '@testing-library/react';

import type { StageZoom } from '../../lib/stage-zoom';
import { ZoomControl } from './ZoomControl';

// Стили-модули в jest не транслируются: достаточно имён классов
jest.mock(
  './ZoomControl.module.css',
  () =>
    new Proxy(
      {},
      {
        get: (_, key) =>
          typeof key === 'string' && key.startsWith('__') ? undefined : String(key),
      }
    )
);

function renderControl(zoom: StageZoom = 0.5, fitScale = 0.2) {
  const onZoomChange = jest.fn();
  const onZoomStep = jest.fn();
  render(
    <ZoomControl
      zoom={zoom}
      fitScale={fitScale}
      onZoomChange={onZoomChange}
      onZoomStep={onZoomStep}
    />
  );
  return { onZoomChange, onZoomStep };
}

const exactInput = () => screen.getByLabelText('Точный масштаб в процентах');
const zoomList = () => screen.getByLabelText('Масштаб холста');

const typePercent = (text: string) => fireEvent.change(exactInput(), { target: { value: text } });

describe('ZoomControl', () => {
  it('кнопки меняют масштаб на шаг: «+» — в 1,1 раза, «−» — во столько же раз меньше', () => {
    const { onZoomStep } = renderControl();
    fireEvent.click(screen.getByRole('button', { name: 'Увеличить масштаб' }));
    fireEvent.click(screen.getByRole('button', { name: 'Уменьшить масштаб' }));
    expect(onZoomStep).toHaveBeenCalledTimes(2);
    expect(onZoomStep.mock.calls[0][0]).toBeCloseTo(1.1, 10);
    expect(onZoomStep.mock.calls[1][0]).toBeCloseTo(1 / 1.1, 10);
  });

  it('на минимальном масштабе «−» выключена', () => {
    renderControl(0.05);
    expect(screen.getByRole('button', { name: 'Уменьшить масштаб' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Увеличить масштаб' })).toBeEnabled();
  });

  it('список: «Вписать» вписывает шаблон, готовый процент — шаг до него', () => {
    const { onZoomChange, onZoomStep } = renderControl();
    fireEvent.change(zoomList(), { target: { value: '1' } });
    expect(onZoomStep).toHaveBeenCalledTimes(1);
    expect(onZoomStep.mock.calls[0][0]).toBeCloseTo(2, 10);
    fireEvent.change(zoomList(), { target: { value: 'fit' } });
    expect(onZoomChange).toHaveBeenCalledWith('fit');
  });

  it('показывает текущий процент: при «Вписать» — фактический масштаб на экране', () => {
    renderControl('fit', 0.187);
    expect(exactInput()).toHaveValue('19');
    expect(zoomList()).toHaveValue('fit');
    expect(screen.getByRole('option', { name: 'Вписать (19%)' })).toBeInTheDocument();
  });

  it('точный процент применяется по Enter', () => {
    const { onZoomStep } = renderControl();
    typePercent('35');
    fireEvent.keyDown(exactInput(), { key: 'Enter' });
    expect(onZoomStep).toHaveBeenCalledTimes(1);
    expect(onZoomStep.mock.calls[0][0]).toBeCloseTo(0.35 / 0.5, 10);
  });

  it('точный процент применяется при уходе из поля', () => {
    const { onZoomStep } = renderControl();
    typePercent('150');
    fireEvent.blur(exactInput());
    expect(onZoomStep).toHaveBeenCalledTimes(1);
    expect(onZoomStep.mock.calls[0][0]).toBeCloseTo(1.5 / 0.5, 10);
  });

  it('дробный процент читается и с запятой, и с точкой', () => {
    const { onZoomStep } = renderControl('fit', 0.187);
    typePercent('23,5');
    fireEvent.keyDown(exactInput(), { key: 'Enter' });
    expect(onZoomStep.mock.calls[0][0]).toBeCloseTo(0.235 / 0.187, 10);
  });

  it('вне пределов — ближайший допустимый: не меньше 5% и не больше 800%', () => {
    const { onZoomStep } = renderControl();
    typePercent('2000');
    fireEvent.keyDown(exactInput(), { key: 'Enter' });
    typePercent('1');
    fireEvent.keyDown(exactInput(), { key: 'Enter' });
    expect(onZoomStep.mock.calls.map(([factor]) => factor)).toEqual([16, 0.1]);
  });

  it('не число — масштаб не меняется', () => {
    const { onZoomStep } = renderControl();
    typePercent('abc');
    fireEvent.keyDown(exactInput(), { key: 'Enter' });
    typePercent('0');
    fireEvent.keyDown(exactInput(), { key: 'Enter' });
    typePercent('');
    fireEvent.blur(exactInput());
    expect(onZoomStep).not.toHaveBeenCalled();
  });

  it('поле не правилось (зашли и вышли) — масштаб остаётся прежним', () => {
    const { onZoomStep } = renderControl('fit', 0.187);
    fireEvent.focus(exactInput());
    fireEvent.blur(exactInput());
    expect(onZoomStep).not.toHaveBeenCalled();
  });

  it('Escape отменяет набранное', () => {
    const { onZoomStep } = renderControl();
    typePercent('35');
    fireEvent.keyDown(exactInput(), { key: 'Escape' });
    expect(exactInput()).toHaveValue('50');
    fireEvent.blur(exactInput());
    expect(onZoomStep).not.toHaveBeenCalled();
  });
});
