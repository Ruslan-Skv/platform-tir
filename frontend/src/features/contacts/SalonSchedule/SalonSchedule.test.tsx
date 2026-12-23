/**
 * Режим работы салона на сайте: живой статус с отсчётом, недельный график, особые периоды,
 * праздники, индивидуальные графики менеджеров и ближайшие изменения — полный вид (страница
 * «Контакты») и компактный (окошко в шапке). «Сейчас» — фиксированный момент: четверг
 * 3 июня 2027, 11:30 по Москве.
 */
import { act, render, screen, within } from '@testing-library/react';

import { SalonOpenStatus } from './SalonOpenStatus';
import type { SalonScheduleSalon } from './SalonSchedule';
import { SalonSchedule } from './SalonSchedule';

// Объявление функцией: jest поднимает jest.mock выше остальных строк, фабрика должна видеть её сразу
function mockCssProxy() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

jest.mock('./SalonSchedule.module.css', mockCssProxy);

/** 3 июня 2027, 11:30 по Москве — салон открыт (9:00–18:00). */
const NOW = new Date('2027-06-03T08:30:00Z');

const manager = (id: string, name: string, displayName?: string) => ({
  id,
  name,
  displayName,
  phone: null,
  email: null,
  responsibilities: null,
  photoUrl: null,
  sortOrder: 0,
});

const salon: SalonScheduleSalon = {
  managers: [manager('m1', 'Иванова Анна', 'Анна'), manager('m2', 'Пётр')],
  workingHours: null,
  temporaryWorkingHours: [
    {
      title: 'Отпуск',
      dateFrom: '2027-06-01',
      dateTo: '2027-06-08',
      weekdays: 'пн-пт: 10-14',
      saturday: null,
      sunday: null,
      active: true,
    },
    {
      title: 'Ремонт',
      dateFrom: '2027-06-20',
      dateTo: '2027-06-21',
      weekdays: null,
      saturday: null,
      sunday: null,
      active: false,
    },
  ],
  today: {
    date: '2027-06-03',
    isOpen: true,
    opensAt: '2027-06-03T06:00:00.000Z',
    closesAt: '2027-06-03T15:00:00.000Z',
    closedKind: null,
    holidayTitle: null,
    managers: [],
  },
  nextOpenAt: '2027-06-04T06:00:00.000Z',
  holidays: [{ title: 'День России', dateFrom: '2027-06-12', dateTo: '2027-06-12' }],
  schedule: {
    weeklyLines: ['пн-пт: 9-18', 'сб: 10-17', 'вс: выходной'],
    employees: [{ managerId: 'm2', lines: ['пн-вс: 11-19'] }],
    changes: [
      { date: '2027-06-03', managerId: 'm1', kind: 'late', startTime: '13:00', endTime: null },
      {
        date: '2027-06-04',
        managerId: 'm2',
        kind: 'approved_day_off',
        startTime: null,
        endTime: null,
      },
      { date: '2027-06-05', managerId: null, kind: 'closed', startTime: null, endTime: null },
    ],
  },
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(NOW);
});

afterEach(() => {
  jest.useRealTimers();
});

describe('SalonSchedule — полный вид', () => {
  it('живой статус: открыто, сколько до закрытия и во сколько', () => {
    render(<SalonSchedule salon={salon} />);
    expect(
      screen.getByText('Открыто · закроется через 6 часов 30 минут · в 18:00')
    ).toBeInTheDocument();
  });

  it('статус пересчитывается со временем', () => {
    render(<SalonSchedule salon={salon} />);
    act(() => {
      jest.advanceTimersByTime(30 * 60_000);
    });
    expect(screen.getByText('Открыто · закроется через 6 часов · в 18:00')).toBeInTheDocument();
  });

  it('недельный график, особые периоды, праздники, графики менеджеров и изменения', () => {
    render(<SalonSchedule salon={salon} />);

    const weekly = within(screen.getByRole('list', { name: 'График по дням недели' })).getAllByRole(
      'listitem'
    );
    expect(weekly.map((item) => item.textContent)).toEqual([
      'пн-пт: 9-18',
      'сб: 10-17',
      'вс: выходной',
    ]);

    // Действующий период — «Отпуск», будущий — «Ремонт» с закрытым салоном
    expect(screen.getByText('Отпуск · с 1 по 8 июня 2027')).toBeInTheDocument();
    expect(screen.getByText('Ремонт · с 20 по 21 июня 2027')).toBeInTheDocument();
    expect(screen.getByText('Салон закрыт', { selector: 'p' })).toBeInTheDocument();

    expect(screen.getByText('Праздничные дни — салон закрыт')).toBeInTheDocument();
    expect(screen.getByText('12 июня — День России')).toBeInTheDocument();

    // Имя менеджера на сайте — без фамилии
    expect(screen.getByText('Индивидуальный график менеджеров')).toBeInTheDocument();
    expect(screen.getByText(/пн-вс: 11-19$/)).toHaveTextContent('Пётр: пн-вс: 11-19');

    const changes = screen.getByText('Ближайшие изменения').nextElementSibling as HTMLElement;
    expect(
      within(changes)
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    ).toEqual([
      'сегодня — Анна — с 13:00 (поздний выход)',
      'завтра — Пётр — выходной (плавающий)',
      'в субботу: салон закрыт — у всех менеджеров выходной',
    ]);
  });

  it('нет графика и данных о сегодняшнем дне — пустой блок', () => {
    const { container } = render(
      <SalonSchedule salon={{ managers: [], workingHours: null, temporaryWorkingHours: [] }} />
    );
    expect(container.textContent).toBe('');
  });
});

describe('SalonSchedule — компактный вид (окошко в шапке)', () => {
  it('статус, обычный график с пометкой, действующий период, график менеджера и изменения за сегодня', () => {
    render(<SalonSchedule salon={salon} compact />);

    expect(
      screen.getByText('Открыто · закроется через 6 часов 30 минут · в 18:00')
    ).toBeInTheDocument();
    const usual = screen.getByText('пн-пт: 9-18 · сб: 10-17 · вс: выходной');
    expect(usual).toHaveTextContent('Обычно: пн-пт: 9-18 · сб: 10-17 · вс: выходной');
    expect(screen.getByText('Отпуск · с 1 по 8 июня 2027: пн-пт: 10-14')).toBeInTheDocument();
    expect(screen.getByText(/пн-вс: 11-19$/)).toHaveTextContent('Пётр: пн-вс: 11-19');
    expect(screen.getByText('Сегодня: Анна — с 13:00 (поздний выход)')).toBeInTheDocument();
    expect(screen.getByText('Закрыто 12 июня — День России')).toBeInTheDocument();

    // Будущий период и изменения на другие дни — только на странице
    expect(screen.queryByText(/Ремонт/)).not.toBeInTheDocument();
    expect(screen.queryByText(/плавающий/)).not.toBeInTheDocument();
  });

  it('без действующего периода обычный график — без пометки', () => {
    render(
      <SalonSchedule
        salon={{
          ...salon,
          temporaryWorkingHours: [],
          holidays: [],
          schedule: { weeklyLines: ['пн-пт: 9-18'], employees: [], changes: [] },
        }}
        compact
      />
    );
    expect(screen.getByText('пн-пт: 9-18')).toBeInTheDocument();
    expect(screen.queryByText(/Обычно/)).not.toBeInTheDocument();
  });
});

describe('SalonOpenStatus — статус салона', () => {
  const openToday = salon.today!;

  it('до открытия: сколько осталось', () => {
    jest.setSystemTime(new Date('2027-06-03T04:00:00Z'));
    render(<SalonOpenStatus today={openToday} nextOpenAt={salon.nextOpenAt} />);
    expect(screen.getByText('Откроется через 2 часа · в 9:00')).toBeInTheDocument();
  });

  it('после закрытия: когда откроется в следующий раз', () => {
    jest.setSystemTime(new Date('2027-06-03T16:00:00Z'));
    render(<SalonOpenStatus today={openToday} nextOpenAt={salon.nextOpenAt} />);
    expect(screen.getByText('Закрыто · откроется завтра в 9:00')).toBeInTheDocument();
  });

  it('нерабочий день: причина закрытия и ближайшее открытие', () => {
    render(
      <SalonOpenStatus
        today={{
          ...openToday,
          isOpen: false,
          opensAt: null,
          closesAt: null,
          closedKind: 'holiday',
          holidayTitle: 'Новый год',
        }}
        nextOpenAt="2028-01-03T06:00:00.000Z"
      />
    );
    expect(
      screen.getByText('Сегодня закрыто · Праздник: Новый год · откроется 3 января в 9:00')
    ).toBeInTheDocument();
  });

  it('день не определён — статуса нет', () => {
    const { container } = render(<SalonOpenStatus today={null} nextOpenAt={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
