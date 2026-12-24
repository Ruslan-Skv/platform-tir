/**
 * Режим работы салона на сайте: живой статус в строке названия («Салон Гермес — сегодня
 * закрыто, откроется завтра в 10:15»), график салона («График работы салона: …») и примечания
 * к нему. Полный вид (страница «Контакты») и компактный (окошко в шапке) — одни и те же
 * строки. «Сейчас» — фиксированный момент: среда 23 декабря 2026, 14:00 по Москве.
 */
import { act, render, screen, within } from '@testing-library/react';

import { renderToString } from 'react-dom/server';

import { SalonOpenStatus } from './SalonOpenStatus';
import type { SalonScheduleSalon } from './SalonSchedule';
import { SalonSchedule, getSalonScheduleInfo } from './SalonSchedule';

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

/** 23 декабря 2026 (среда), 14:00 по Москве */
const NOW = new Date('2026-12-23T11:00:00Z');

/** Салон «Гермес» со скриншота: единственный менеджер со своим графиком, сегодня у неё выходной. */
const salon: SalonScheduleSalon = {
  workingHours: null,
  temporaryWorkingHours: [],
  today: {
    date: '2026-12-23',
    isOpen: false,
    opensAt: null,
    closesAt: null,
    closedKind: 'approved_day_off',
    holidayTitle: null,
    managers: [],
  },
  // Завтра, 10:15 по Москве
  nextOpenAt: '2026-12-24T07:15:00.000Z',
  holidays: [{ title: 'Новый год!', dateFrom: '2026-12-31', dateTo: '2027-01-10' }],
  schedule: {
    weeklyLines: ['пн: выходной', 'вт-пт: 10:15-17:30', 'сб: 12-16', 'вс: выходной'],
    deviations: [
      { kind: 'closed', closedKind: 'vacation', dateFrom: '2026-12-25', dateTo: '2026-12-25' },
    ],
  },
};

const SCHEDULE_LINE =
  'График работы салона: пн: выходной · вт-пт: 10:15-17:30 · сб: 12-16 · вс: выходной';

function noteTexts(container: HTMLElement): string[] {
  return within(container)
    .getAllByRole('listitem')
    .map((item) => item.textContent);
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(NOW);
});

afterEach(() => {
  jest.useRealTimers();
});

describe('SalonSchedule — график салона и примечания к нему', () => {
  it('график, по которому салон реально работает, — одной строкой; примечания — по дате начала', () => {
    const { container } = render(<SalonSchedule salon={salon} />);

    const line = screen.getByText('График работы салона:').closest('p');
    expect(line).toHaveTextContent(SCHEDULE_LINE);
    expect(screen.getByRole('list', { name: 'Примечание' })).toBeInTheDocument();
    expect(noteTexts(container)).toEqual([
      '25 декабря салон закрыт — отпуск',
      '31 декабря – 10 января салон закрыт — Новый год!',
    ]);
  });

  it('компактный вид (окошко в шапке) — те же строки, только с классом компактности', () => {
    const { container } = render(<SalonSchedule salon={salon} compact />);

    expect(container.firstChild).toHaveClass('compact');
    expect(screen.getByText('График работы салона:').closest('p')).toHaveTextContent(SCHEDULE_LINE);
    expect(noteTexts(container)).toEqual([
      '25 декабря салон закрыт — отпуск',
      '31 декабря – 10 января салон закрыт — Новый год!',
    ]);
  });

  it('нет ни графика, ни примечаний — пустой блок', () => {
    const { container } = render(
      <SalonSchedule salon={{ workingHours: null, temporaryWorkingHours: [] }} />
    );
    expect(container.textContent).toBe('');
  });

  it('действующий особый период — вместо недельного графика, с датой конца в примечании; будущий — в примечании', () => {
    const { container } = render(
      <SalonSchedule
        salon={{
          ...salon,
          holidays: [],
          schedule: { weeklyLines: salon.schedule!.weeklyLines, deviations: [] },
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
              // В режиме по офису пустые строки периода — салон закрыт
              title: 'Ремонт',
              dateFrom: '2027-06-20',
              dateTo: '2027-06-21',
              weekdays: null,
              saturday: null,
              sunday: null,
              active: false,
            },
          ],
        }}
      />
    );

    expect(screen.getByText('График работы салона:').closest('p')).toHaveTextContent(
      'График работы салона: пн-пт: 10-14'
    );
    expect(noteTexts(container)).toEqual([
      'Отпуск — до 8 июня 2027',
      'Ремонт · с 20 по 21 июня 2027: салон закрыт',
    ]);
  });

  it('действующий период без строк — графика нет, салон закрыт до конца периода', () => {
    render(
      <SalonSchedule
        salon={{
          ...salon,
          holidays: [],
          schedule: { weeklyLines: salon.schedule!.weeklyLines, deviations: [] },
          temporaryWorkingHours: [
            {
              title: 'Ремонт',
              dateFrom: '2026-12-20',
              dateTo: '2026-12-21',
              weekdays: null,
              saturday: null,
              sunday: null,
              active: true,
            },
          ],
        }}
      />
    );

    expect(screen.queryByText('График работы салона:')).not.toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Салон закрыт до 21 декабря 2026 — Ремонт',
    ]);
  });

  it('старый бэкенд без расчёта по менеджерам — график из строк режима салона', () => {
    render(
      <SalonSchedule
        salon={{
          workingHours: { weekdays: 'пн-пт: 11-19', saturday: 'сб: 12-16', sunday: 'вс: выходной' },
          temporaryWorkingHours: [],
        }}
      />
    );

    expect(screen.getByText('График работы салона:').closest('p')).toHaveTextContent(
      'График работы салона: пн-пт: 11-19 · сб: 12-16 · вс: выходной'
    );
    expect(screen.queryByRole('list', { name: 'Примечание' })).not.toBeInTheDocument();
  });

  it('getSalonScheduleInfo — те же данные без рендера: график, примечания, начало праздника — сегодня', () => {
    expect(getSalonScheduleInfo(salon)).toEqual({
      scheduleLines: ['пн: выходной', 'вт-пт: 10:15-17:30', 'сб: 12-16', 'вс: выходной'],
      notes: [
        '25 декабря салон закрыт — отпуск',
        '31 декабря – 10 января салон закрыт — Новый год!',
      ],
    });

    // Праздник уже начался — в примечании «до …», и стоит на сегодняшнем дне
    expect(
      getSalonScheduleInfo({
        ...salon,
        today: {
          ...salon.today!,
          date: '2027-01-03',
          closedKind: 'holiday',
          holidayTitle: 'Новый год!',
        },
        schedule: { weeklyLines: [], deviations: [] },
      }).notes
    ).toEqual(['до 10 января салон закрыт — Новый год!']);
  });
});

describe('SalonOpenStatus — живой статус в строке названия салона', () => {
  const title = (
    today: SalonScheduleSalon['today'],
    nextOpenAt: SalonScheduleSalon['nextOpenAt']
  ) => (
    <p>
      Салон Гермес
      <SalonOpenStatus today={today} nextOpenAt={nextOpenAt} />
    </p>
  );

  it('на сервере и при первом рендере — только часы на сегодня, без отсчёта', () => {
    const html = renderToString(title(salon.today, salon.nextOpenAt));
    // Тире не остаётся в конце строки названия, точка — в начале следующей: неразрывные пробелы
    expect(html).toContain('Салон Гермес<span class="status"');
    expect(html).toContain('>\u00A0— <span class="statusDot"');
    expect(html).toContain('\u00A0сегодня: закрыто');

    const openToday = {
      ...salon.today!,
      isOpen: true,
      opensAt: '2026-12-23T07:15:00.000Z',
      closesAt: '2026-12-23T14:30:00.000Z',
      closedKind: null,
    };
    expect(renderToString(title(openToday, null))).toContain('\u00A0сегодня: 10:15–17:30');
  });

  it('закрыт сегодня — когда откроется в следующий раз', () => {
    render(title(salon.today, salon.nextOpenAt));
    expect(screen.getByText('Салон Гермес')).toHaveTextContent(
      'Салон Гермес — сегодня закрыто, откроется завтра в 10:15'
    );
  });

  it('открыт — сколько до закрытия; пересчитывается со временем', () => {
    render(
      title(
        {
          ...salon.today!,
          isOpen: true,
          opensAt: '2026-12-23T07:15:00.000Z',
          closesAt: '2026-12-23T14:30:00.000Z',
          closedKind: null,
        },
        null
      )
    );
    // 14:00 → 17:30
    expect(screen.getByText('Салон Гермес')).toHaveTextContent(
      'Салон Гермес — сегодня открыто, закроется через 3 часа 30 минут · в 17:30'
    );

    act(() => {
      jest.advanceTimersByTime(30 * 60_000);
    });
    expect(screen.getByText('Салон Гермес')).toHaveTextContent(
      'Салон Гермес — сегодня открыто, закроется через 3 часа · в 17:30'
    );
  });

  it('ещё не открылся — когда откроется сегодня', () => {
    jest.setSystemTime(new Date('2026-12-23T07:00:00Z'));
    render(
      title(
        {
          ...salon.today!,
          isOpen: true,
          opensAt: '2026-12-23T09:00:00.000Z',
          closesAt: '2026-12-23T14:30:00.000Z',
          closedKind: null,
        },
        null
      )
    );
    expect(screen.getByText('Салон Гермес')).toHaveTextContent(
      'Салон Гермес — сегодня откроется через 2 часа · в 12:00'
    );
  });

  it('закрыт дольше двух недель — просто «сегодня закрыто»', () => {
    render(title(salon.today, null));
    expect(screen.getByText('Салон Гермес')).toHaveTextContent('Салон Гермес — сегодня закрыто');
  });

  it('день салона не определён — только название', () => {
    const { container } = render(title(null, null));
    expect(container.textContent).toBe('Салон Гермес');
  });
});
