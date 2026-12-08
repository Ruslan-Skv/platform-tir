/** Поля редактора шаблонов: точное значение у ползунка, HEX-код цвета, Enter в однострочном тексте. */
import { fireEvent, render, screen } from '@testing-library/react';

import { useState } from 'react';

import { ColorField, RangeField, TextAreaField } from './EditorFields';

// Стили-модули в jest не транслируются: достаточно имён классов
jest.mock(
  './EditorFields.module.css',
  () =>
    new Proxy(
      {},
      {
        get: (_, key) =>
          typeof key === 'string' && key.startsWith('__') ? undefined : String(key),
      }
    )
);

function ControlledRange({
  initial,
  unit,
  toInputValue,
  fromInputValue,
  step = 1,
  min = 0,
  max = 100,
}: {
  initial: number;
  unit?: string;
  toInputValue?: (value: number) => number;
  fromInputValue?: (input: number) => number;
  step?: number;
  min?: number;
  max?: number;
}) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <RangeField
        label="Величина"
        value={value}
        min={min}
        max={max}
        step={step}
        unit={unit}
        toInputValue={toInputValue}
        fromInputValue={fromInputValue}
        onChange={setValue}
      />
      <output data-testid="value">{value}</output>
    </>
  );
}

const exactInput = () => screen.getByLabelText('Величина — точное значение');
const valueShown = () => screen.getByTestId('value').textContent;

const typeAndEnter = (text: string) => {
  fireEvent.focus(exactInput());
  fireEvent.change(exactInput(), { target: { value: text } });
  fireEvent.keyDown(exactInput(), { key: 'Enter' });
};

describe('RangeField', () => {
  it('показывает рядом с ползунком поле точного значения с единицей измерения', () => {
    render(<ControlledRange initial={63} unit="%" />);
    expect(screen.getByLabelText('Величина')).toHaveValue('63');
    expect(exactInput()).toHaveValue(63);
    expect(screen.getByText('%')).toBeInTheDocument();
  });

  it('точное значение применяется целиком по Enter', () => {
    render(<ControlledRange initial={63} unit="%" />);
    typeAndEnter('37');
    expect(valueShown()).toBe('37');
  });

  it('точное значение применяется при уходе из поля', () => {
    render(<ControlledRange initial={63} />);
    fireEvent.focus(exactInput());
    fireEvent.change(exactInput(), { target: { value: '12' } });
    fireEvent.blur(exactInput());
    expect(valueShown()).toBe('12');
  });

  it('значение за пределами прижимается к границам, как у ползунка', () => {
    render(<ControlledRange initial={50} />);
    typeAndEnter('150');
    expect(valueShown()).toBe('100');
    typeAndEnter('-5');
    expect(valueShown()).toBe('0');
  });

  it('значение между шагами прилипает к ближайшему шагу', () => {
    render(<ControlledRange initial={50} />);
    typeAndEnter('63.4');
    expect(valueShown()).toBe('63');
    typeAndEnter('63.5');
    expect(valueShown()).toBe('64');
  });

  it('не число не меняет величину, поле возвращает текущее значение', () => {
    render(<ControlledRange initial={63} />);
    typeAndEnter('abc');
    expect(valueShown()).toBe('63');
    expect(exactInput()).toHaveValue(63);
  });

  it('поле следует за ползунком', () => {
    render(<ControlledRange initial={63} />);
    fireEvent.change(screen.getByLabelText('Величина'), { target: { value: '21' } });
    expect(exactInput()).toHaveValue(21);
  });

  it('пересчитывает единицы: хранится 1, показывается и вводится «100»', () => {
    render(
      <ControlledRange
        initial={1}
        min={0.25}
        max={4}
        step={0.05}
        unit="%"
        toInputValue={(value) => Math.round(value * 100)}
        fromInputValue={(percent) => percent / 100}
      />
    );
    expect(exactInput()).toHaveValue(100);
    typeAndEnter('150');
    expect(valueShown()).toBe('1.5');
    expect(exactInput()).toHaveValue(150);
    // шаг ползунка — 5 процентных пунктов
    typeAndEnter('123');
    expect(exactInput()).toHaveValue(125);
  });
});

function ControlledColor({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <ColorField label="Цвет" value={value} onChange={setValue} />
      <output data-testid="color">{value}</output>
    </>
  );
}

describe('ColorField', () => {
  it('HEX-код вводится руками, даже без решётки', () => {
    render(<ControlledColor initial="#2d2d2d" />);
    const hex = screen.getByLabelText('Цвет — HEX-код');
    fireEvent.focus(hex);
    fireEvent.change(hex, { target: { value: 'd90652' } });
    fireEvent.keyDown(hex, { key: 'Enter' });
    expect(screen.getByTestId('color').textContent).toBe('#d90652');
  });

  it('короткая запись HEX разворачивается, когда уходишь из поля', () => {
    render(<ControlledColor initial="#2d2d2d" />);
    const hex = screen.getByLabelText('Цвет — HEX-код');
    fireEvent.focus(hex);
    fireEvent.change(hex, { target: { value: '#f02' } });
    fireEvent.blur(hex);
    expect(screen.getByTestId('color').textContent).toBe('#ff0022');
  });

  it('не цвет не применяется: поле возвращает текущий код', () => {
    render(<ControlledColor initial="#2d2d2d" />);
    const hex = screen.getByLabelText('Цвет — HEX-код');
    fireEvent.focus(hex);
    fireEvent.change(hex, { target: { value: 'зелёный' } });
    fireEvent.keyDown(hex, { key: 'Enter' });
    expect(screen.getByTestId('color').textContent).toBe('#2d2d2d');
    expect(hex).toHaveValue('#2d2d2d');
  });
});

describe('TextAreaField', () => {
  const textarea = (container: HTMLElement) => {
    const field = container.querySelector('textarea');
    if (!field) throw new Error('В поле нет текстовой области');
    return field;
  };

  it('без переноса строк Enter не вставляет разрыв строки и завершает правку', () => {
    const onChange = jest.fn();
    const { container } = render(
      <TextAreaField label="Текст" value="одна строка" multiline={false} onChange={onChange} />
    );
    const field = textarea(container);
    field.focus();

    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    fireEvent(field, enter);

    expect(enter.defaultPrevented).toBe(true);
    expect(document.activeElement).not.toBe(field);
    expect(onChange).not.toHaveBeenCalled();
    expect(field.value).toBe('одна строка');
  });

  it('с переносом строк Enter остаётся браузеру — вставляется разрыв строки', () => {
    const { container } = render(
      <TextAreaField label="Текст" value="строка" multiline onChange={() => {}} />
    );
    const field = textarea(container);
    field.focus();

    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    fireEvent(field, enter);

    expect(enter.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(field);
  });
});
