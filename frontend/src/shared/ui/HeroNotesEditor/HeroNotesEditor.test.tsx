/** Редактор пунктов с иконками в шапке раздела: правка текста и иконки, добавление, удаление. */
import { fireEvent, render, screen } from '@testing-library/react';

import { HeroNotesEditor } from './HeroNotesEditor';

// Стили-модули в jest не транслируются: достаточно имён классов
jest.mock(
  './HeroNotesEditor.module.css',
  () =>
    new Proxy(
      {},
      {
        get: (_, key) =>
          typeof key === 'string' && key.startsWith('__') ? undefined : String(key),
      }
    )
);

const NOTES = [
  { icon: 'Clock', text: 'Бесплатный замер' },
  { icon: null, text: 'Монтаж за 1 день' },
];

const NO_CALLS = jest.fn();

describe('HeroNotesEditor', () => {
  it('рисует строку на каждый пункт: выбранная иконка, текст и её предпросмотр', () => {
    render(<HeroNotesEditor notes={NOTES} onChange={NO_CALLS} />);

    expect(screen.getByLabelText('Иконка пункта 1')).toHaveValue('Clock');
    expect(screen.getByLabelText('Текст пункта 1')).toHaveValue('Бесплатный замер');
    expect(screen.getByLabelText('Иконка пункта 2')).toHaveValue('');
    expect(screen.getByLabelText('Текст пункта 2')).toHaveValue('Монтаж за 1 день');
    // «Без иконки» — тоже иконка по умолчанию, поэтому предпросмотр есть у каждой строки
    expect(document.querySelectorAll('svg')).toHaveLength(2);
  });

  it('изменение текста отдаёт новый список, остальные пункты не трогает', () => {
    const onChange = jest.fn();
    render(<HeroNotesEditor notes={NOTES} onChange={onChange} />);

    fireEvent.change(screen.getByLabelText('Текст пункта 1'), { target: { value: 'Замер' } });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith([
      { icon: 'Clock', text: 'Замер' },
      { icon: null, text: 'Монтаж за 1 день' },
    ]);
  });

  it('иконка меняется списком, «Без иконки» сохраняется как null', () => {
    const onChange = jest.fn();
    render(<HeroNotesEditor notes={NOTES} onChange={onChange} />);

    fireEvent.change(screen.getByLabelText('Иконка пункта 2'), { target: { value: 'Truck' } });
    fireEvent.change(screen.getByLabelText('Иконка пункта 1'), { target: { value: '' } });

    expect(onChange).toHaveBeenNthCalledWith(1, [
      { icon: 'Clock', text: 'Бесплатный замер' },
      { icon: 'Truck', text: 'Монтаж за 1 день' },
    ]);
    expect(onChange).toHaveBeenNthCalledWith(2, [
      { icon: null, text: 'Бесплатный замер' },
      { icon: null, text: 'Монтаж за 1 день' },
    ]);
  });

  it('удаление убирает пункт из списка', () => {
    const onChange = jest.fn();
    render(<HeroNotesEditor notes={NOTES} onChange={onChange} />);

    fireEvent.click(screen.getByLabelText('Удалить пункт 1'));

    expect(onChange).toHaveBeenCalledWith([{ icon: null, text: 'Монтаж за 1 день' }]);
  });

  it('добавляет пустой пункт, пока не достигнут максимум', () => {
    const onChange = jest.fn();
    render(<HeroNotesEditor notes={NOTES} onChange={onChange} maxNotes={3} />);

    fireEvent.click(screen.getByRole('button', { name: '+ Добавить пункт' }));

    expect(onChange).toHaveBeenCalledWith([...NOTES, { icon: 'CheckBadge', text: '' }]);
  });

  it('не показывает кнопку добавления на максимуме', () => {
    render(<HeroNotesEditor notes={NOTES} onChange={NO_CALLS} maxNotes={2} />);

    expect(screen.queryByRole('button', { name: '+ Добавить пункт' })).not.toBeInTheDocument();
  });
});
