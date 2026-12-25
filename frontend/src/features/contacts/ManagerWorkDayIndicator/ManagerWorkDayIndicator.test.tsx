/**
 * Кружок у имени менеджера на сайте: показывается только менеджерам с учётом времени, залит,
 * пока менеджер на работе (день открыт и по графику не кончился), с подсказкой при наведении.
 * Статус приходит с сервера, а пока страница открыта — уточняется опросом. «Сейчас» здесь —
 * понедельник 7 июня 2027, 11:00 по Москве; рабочий день по графику — до 18:00.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';

import { ManagerWorkDayIndicator } from './ManagerWorkDayIndicator';

// Объявление функцией: jest поднимает jest.mock выше остальных строк, фабрика должна видеть её сразу
function mockCssProxy() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

jest.mock('./ManagerWorkDayIndicator.module.css', mockCssProxy);
jest.mock('@/shared/ui/BadgeTooltip/BadgeTooltip.module.css', mockCssProxy);

const mockUseManagersAtWork = jest.fn();
jest.mock('../useManagersAtWork', () => ({
  useManagersAtWork: (enabled: boolean) => mockUseManagersAtWork(enabled),
}));

/** 18:00 по Москве — конец рабочего дня по графику */
const ENDS_AT = '2027-06-07T15:00:00.000Z';
const openDay = { isOpen: true, endsAt: ENDS_AT };
const closedDay = { isOpen: false, endsAt: ENDS_AT };

function renderIndicator(workDay: typeof openDay | null | undefined, managerId = 'm1') {
  return render(<ManagerWorkDayIndicator managerId={managerId} workDay={workDay} />);
}

beforeEach(() => {
  mockUseManagersAtWork.mockReset().mockReturnValue({ data: undefined });
  jest.useFakeTimers({ now: new Date('2027-06-07T08:00:00.000Z') });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('ManagerWorkDayIndicator', () => {
  it('нет сотрудника с учётом времени — кружка нет, статус не опрашивается', () => {
    const { container } = renderIndicator(null);

    expect(container).toBeEmptyDOMElement();
    expect(mockUseManagersAtWork).toHaveBeenLastCalledWith(false);
  });

  it('менеджер на работе — залитый кружок, подсказка «Я уже на работе»', () => {
    renderIndicator(openDay);

    expect(screen.getByRole('img', { name: 'Я уже на работе' }).className).toContain('dotAtWork');
    expect(mockUseManagersAtWork).toHaveBeenLastCalledWith(true);
  });

  it('день не открыт — кружок без заливки, подсказка «Пока не на работе»', () => {
    renderIndicator(closedDay);

    expect(screen.getByRole('img', { name: 'Пока не на работе' }).className).not.toContain(
      'dotAtWork'
    );
  });

  it('рабочий день кончился по графику — заливка снята, хотя день в системе ещё открыт', () => {
    // Ровно 18:00 по Москве
    jest.setSystemTime(new Date(ENDS_AT));
    renderIndicator(openDay);

    // Первый рендер — как на сервере; после него кружок сверяется с концом дня
    expect(screen.getByRole('img', { name: 'Пока не на работе' }).className).not.toContain(
      'dotAtWork'
    );
  });

  it('пока день идёт, заливка держится и снимается, когда по часам наступает конец дня', () => {
    // 17:59 по Москве
    jest.setSystemTime(new Date('2027-06-07T14:59:00.000Z'));
    renderIndicator(openDay);
    expect(screen.getByRole('img', { name: 'Я уже на работе' })).toBeInTheDocument();

    act(() => {
      jest.setSystemTime(new Date(ENDS_AT));
      jest.advanceTimersByTime(60_000);
    });

    expect(screen.getByRole('img', { name: 'Пока не на работе' }).className).not.toContain(
      'dotAtWork'
    );
  });

  it('опрос сервера уточняет статус без перезагрузки: менеджер завершил день — заливка снята', () => {
    mockUseManagersAtWork.mockReturnValue({ data: { managers: { m1: closedDay } } });

    renderIndicator(openDay);

    expect(screen.getByRole('img', { name: 'Пока не на работе' }).className).not.toContain(
      'dotAtWork'
    );
  });

  it('опрос сервера: менеджер открыл день — заливка появилась', () => {
    mockUseManagersAtWork.mockReturnValue({ data: { managers: { m1: openDay } } });

    renderIndicator(closedDay);

    expect(screen.getByRole('img', { name: 'Я уже на работе' }).className).toContain('dotAtWork');
  });

  it('ответ опроса без этого менеджера — верим данным страницы', () => {
    mockUseManagersAtWork.mockReturnValue({ data: { managers: {} } });

    renderIndicator(openDay);

    expect(screen.getByRole('img', { name: 'Я уже на работе' })).toBeInTheDocument();
  });

  it('конец дня не определён — кружок гаснет только закрытием дня', () => {
    renderIndicator({ isOpen: true, endsAt: null });
    // 23:00 по Москве: графика нет, день в системе открыт
    jest.setSystemTime(new Date('2027-06-07T20:00:00.000Z'));

    act(() => {
      jest.advanceTimersByTime(60_000);
    });

    expect(screen.getByRole('img', { name: 'Я уже на работе' })).toBeInTheDocument();
  });

  it('наведение на кружок — подсказка; уход курсора — подсказка закрывается', async () => {
    renderIndicator(openDay);
    const dot = screen.getByRole('img', { name: 'Я уже на работе' });

    fireEvent.mouseEnter(dot);
    await act(async () => {
      jest.advanceTimersByTime(200);
    });
    expect(screen.getByRole('tooltip')).toHaveTextContent('Я уже на работе');

    fireEvent.mouseLeave(dot);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('фокус с клавиатуры — та же подсказка', async () => {
    renderIndicator(closedDay);

    fireEvent.focus(screen.getByRole('img', { name: 'Пока не на работе' }));
    await act(async () => {
      jest.advanceTimersByTime(200);
    });

    expect(screen.getByRole('tooltip')).toHaveTextContent('Пока не на работе');
  });
});
