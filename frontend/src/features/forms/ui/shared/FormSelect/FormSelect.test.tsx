/**
 * Поле-выбор: список открывается, вариант выбирается мышью и клавиатурой, раскрытие
 * вверх или вниз — по тому, где в прокручиваемом предке больше места.
 * Стили-модули в jest не транслируются: имена классов — из заглушки.
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { useState } from 'react';

import { FormSelect } from './FormSelect';

// Объявление функцией: jest поднимает jest.mock выше остальных строк, фабрика должна видеть её сразу
function mockCssProxy() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

jest.mock('./FormSelect.module.css', mockCssProxy);
jest.mock('../FormField/FormField.module.css', mockCssProxy);

const OPTIONS = [
  { value: '', label: 'Не выбрано' },
  { value: 'doors', label: 'Двери' },
  { value: 'windows', label: 'Окна' },
  { value: 'ceilings', label: 'Потолки' },
];

const trigger = () => screen.getByRole('button', { name: /Интересующий товар/ });

/** Поле с состоянием, как в форме: выбор сразу отражается на кнопке */
function ControlledSelect({ onChange }: { onChange: (value: string) => void }) {
  const [value, setValue] = useState('');
  return (
    <FormSelect
      label="Интересующий товар"
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
      options={OPTIONS}
    />
  );
}

/** Поле внутри прокручиваемого предка; геометрию в jsdom задаём вручную */
const renderInScroller = () => {
  const { container } = render(
    <div style={{ overflowY: 'auto' }}>
      <FormSelect label="Интересующий товар" value="" onChange={jest.fn()} options={OPTIONS} />
    </div>
  );
  const scroller = container.firstElementChild as HTMLElement;
  const root = scroller.firstElementChild as HTMLElement;
  return { root, scroller };
};

const mockListHeight = (height: number) => {
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
    configurable: true,
    get: () => height,
  });
};

/** Геометрия в jsdom: поле высотой 56px, над ним и под ним — заданные запасы высоты */
const mockRects = (root: HTMLElement, scroller: HTMLElement, above: number, below: number) => {
  const top = 300;
  root.getBoundingClientRect = () => ({ top, bottom: top + 56 }) as DOMRect;
  scroller.getBoundingClientRect = () =>
    ({ top: top - above, bottom: top + 56 + below }) as DOMRect;
};

/** Headless UI доделывает закрытие списка в отложенных задачах — дождаться их внутри act */
const settle = () =>
  act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      })
  );

describe('FormSelect', () => {
  it('пока ничего не выбрано — текст-подсказка; выбранный вариант — на кнопке', async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    render(<ControlledSelect onChange={onChange} />);

    expect(trigger()).toHaveTextContent('Не выбрано');
    expect(trigger()).toHaveAttribute('data-placeholder');

    await user.click(trigger());
    // Открытый список держит поле «активным» (синяя рамка): фокус при этом в самом списке
    expect(trigger()).toHaveAttribute('data-field-active');
    await user.click(await screen.findByRole('option', { name: 'Окна' }));
    await settle();

    expect(onChange).toHaveBeenCalledWith('windows');
    expect(trigger()).toHaveTextContent('Окна');
    expect(trigger()).not.toHaveAttribute('data-placeholder');
    expect(trigger()).not.toHaveAttribute('data-field-active');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('список закрывается клавишей Escape, ничего не меняя', async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    render(<ControlledSelect onChange={onChange} />);

    await user.click(trigger());
    await screen.findByRole('option', { name: 'Двери' });
    await user.keyboard('{Escape}');
    await settle();

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('раскрывается вверх, если внизу места меньше, и не выше, чем там есть', async () => {
    const user = userEvent.setup();
    const { root, scroller } = renderInScroller();
    mockRects(root, scroller, 260, 60);
    mockListHeight(300);

    await user.click(trigger());
    await screen.findByRole('option', { name: 'Двери' });

    expect(root).toHaveAttribute('data-drop-up', 'true');
    expect(root.style.getPropertyValue('--select-max-height')).toBe('250px');
  });

  it('раскрывается вниз, когда снизу места хватает, и не выше самого списка', async () => {
    const user = userEvent.setup();
    const { root, scroller } = renderInScroller();
    mockRects(root, scroller, 200, 644);
    mockListHeight(300);

    await user.click(trigger());
    await screen.findByRole('option', { name: 'Двери' });

    expect(root).not.toHaveAttribute('data-drop-up');
    expect(root.style.getPropertyValue('--select-max-height')).toBe('302px');
  });

  it('выбранное значение показывается, даже если его нет среди вариантов', () => {
    render(<FormSelect label="Товар" value="custom" onChange={jest.fn()} options={OPTIONS} />);

    expect(screen.getByRole('button', { name: /Товар/ })).toHaveTextContent('custom');
  });

  it('пока варианта нет — показывается подсказка', async () => {
    render(
      <FormSelect
        label="Товар"
        value=""
        onChange={jest.fn()}
        options={OPTIONS.slice(1)}
        placeholder="Выберите товар"
      />
    );

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Товар/ })).toHaveTextContent('Выберите товар')
    );
  });

  it('выбранное значение — поле помечено как заполненное верно', () => {
    render(
      <FormSelect label="Товар" value="windows" onChange={jest.fn()} options={OPTIONS} valid />
    );

    expect(screen.getByRole('button', { name: /Товар/ })).toHaveAttribute('data-valid');
  });

  it('ошибка: кнопка объявлена неверной, текст ошибки — её доступное описание; ушла — снялось', () => {
    const { rerender } = render(
      <FormSelect
        label="Товар"
        value=""
        onChange={jest.fn()}
        options={OPTIONS}
        error="Выберите товар"
      />
    );
    const triggerWithError = screen.getByRole('button', { name: /Товар/ });

    expect(triggerWithError).toHaveAttribute('aria-invalid', 'true');
    expect(triggerWithError).toHaveAccessibleDescription('Выберите товар');

    rerender(<FormSelect label="Товар" value="" onChange={jest.fn()} options={OPTIONS} />);

    expect(screen.getByRole('button', { name: /Товар/ })).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByText('Выберите товар')).not.toBeInTheDocument();
  });

  it('обязательное поле — со звёздочкой у подписи', () => {
    render(<FormSelect label="Товар" value="" onChange={jest.fn()} options={OPTIONS} required />);

    expect(screen.getByRole('button', { name: /Товар/ })).toHaveTextContent('*');
  });

  it('варианты раскладываются в две колонки: десять — это пять строк', async () => {
    const user = userEvent.setup();
    const options = Array.from({ length: 10 }, (_, index) => ({
      value: `option-${index}`,
      label: `Вариант ${index + 1}`,
    }));
    const { container } = render(
      <FormSelect label="Товар" value="" onChange={jest.fn()} options={options} />
    );

    await user.click(screen.getByRole('button', { name: /Товар/ }));
    await screen.findByRole('option', { name: 'Вариант 10' });

    expect(container.firstElementChild).toHaveStyle('--select-rows: 5');
  });
});
