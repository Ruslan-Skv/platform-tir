import {
  type SalonDay,
  companyDate,
  formatClosedReason,
  formatCompanyClock,
  formatDayLabel,
  formatDaysRange,
  formatDeviationNote,
  formatHolidayNote,
  formatOpenStatus,
  formatTimeUntil,
  formatTodayHours,
  formatWorkingHours,
  formatWorkingHoursPeriod,
  getSalonOpenStatus,
  getWorkingHoursLines,
  shownTemporaryWorkingHours,
} from './index';

/** 3 июня 2027 (четверг), 11:30 по Москве */
const NOW = new Date('2027-06-03T08:30:00Z');

/** Неразрывный пробел — им время в текстах привязано к предлогу. */
const NBSP = '\u00A0';

/** День салона 9:00–18:00 по Москве в дату «ГГГГ-ММ-ДД». */
function openDay(date: string): SalonDay {
  return {
    date,
    isOpen: true,
    opensAt: `${date}T06:00:00.000Z`,
    closesAt: `${date}T15:00:00.000Z`,
    closedKind: null,
    holidayTitle: null,
    managers: [],
  };
}

const closedDay: SalonDay = {
  ...openDay('2027-06-03'),
  isOpen: false,
  opensAt: null,
  closesAt: null,
  closedKind: 'holiday',
  holidayTitle: 'Новый год',
};

describe('строки режима работы', () => {
  it('для показа — только заполненные, в порядке пн-пт, сб, вс', () => {
    const hours = { weekdays: 'пн-пт: 10-20', saturday: null, sunday: 'вс: выходной' };

    expect(getWorkingHoursLines(hours)).toEqual(['пн-пт: 10-20', 'вс: выходной']);
    expect(formatWorkingHours(hours)).toBe('пн-пт: 10-20 · вс: выходной');
  });

  it('режима нет (не заполнен или старый бэкенд) — пусто', () => {
    expect(getWorkingHoursLines(undefined)).toEqual([]);
    expect(getWorkingHoursLines(null)).toEqual([]);
    expect(formatWorkingHours({ weekdays: null, saturday: null, sunday: null })).toBe('');
  });
});

describe('период временного режима по-русски', () => {
  it('несколько дней одного месяца: день начала, месяц и год — у конца', () => {
    expect(formatWorkingHoursPeriod({ dateFrom: '2027-06-01', dateTo: '2027-06-08' })).toBe(
      'с 1 по 8 июня 2027'
    );
  });

  it('один день — без «с … по …»', () => {
    expect(formatWorkingHoursPeriod({ dateFrom: '2027-06-15', dateTo: '2027-06-15' })).toBe(
      '15 июня 2027'
    );
  });

  it('месяцы одного года: у начала месяц тоже', () => {
    expect(formatWorkingHoursPeriod({ dateFrom: '2027-06-20', dateTo: '2027-07-15' })).toBe(
      'с 20 июня по 15 июля 2027'
    );
  });

  it('разные годы: год у обеих дат', () => {
    expect(formatWorkingHoursPeriod({ dateFrom: '2026-12-20', dateTo: '2027-01-10' })).toBe(
      'с 20 декабря 2026 по 10 января 2027'
    );
  });

  it('без конца — «с …», без начала — «до … включительно», без границ — пусто', () => {
    expect(formatWorkingHoursPeriod({ dateFrom: '2027-06-01', dateTo: null })).toBe(
      'с 1 июня 2027'
    );
    expect(formatWorkingHoursPeriod({ dateFrom: null, dateTo: '2027-06-08' })).toBe(
      'до 8 июня 2027 включительно'
    );
    expect(formatWorkingHoursPeriod({ dateFrom: null, dateTo: null })).toBe('');
  });

  it('не зависит от часового пояса: даты разбираются как UTC-полночь', () => {
    const save = process.env.TZ;
    process.env.TZ = 'America/Los_Angeles';
    try {
      expect(formatWorkingHoursPeriod({ dateFrom: '2027-06-01', dateTo: '2027-06-08' })).toBe(
        'с 1 по 8 июня 2027'
      );
    } finally {
      if (save === undefined) delete process.env.TZ;
      else process.env.TZ = save;
    }
  });
});

describe('диапазон дней', () => {
  it('один день, дни одного месяца, разные месяцы', () => {
    expect(formatDaysRange('2027-06-01', '2027-06-01')).toBe('1 июня');
    expect(formatDaysRange('2027-06-01', '2027-06-08')).toBe('1–8 июня');
    expect(formatDaysRange('2026-12-20', '2027-01-10')).toBe('20 декабря – 10 января');
  });
});

describe('день по-русски относительно «сейчас»', () => {
  it('сегодня, завтра, день недели на ближайшую неделю, дальше — число и месяц', () => {
    expect(formatDayLabel('2027-06-03', NOW)).toBe('сегодня');
    expect(formatDayLabel('2027-06-04', NOW)).toBe('завтра');
    expect(formatDayLabel('2027-06-05', NOW)).toBe('в субботу');
    expect(formatDayLabel('2027-06-09', NOW)).toBe('в среду');
    expect(formatDayLabel('2027-06-10', NOW)).toBe('10 июня');
  });

  it('день считается в часовом поясе компании: вечер по Гринвичу — уже завтра в Москве', () => {
    // 23:30 UTC 3 июня — 02:30 4 июня в Москве
    expect(companyDate(new Date('2027-06-03T23:30:00Z'))).toBe('2027-06-04');
    expect(formatDayLabel('2027-06-04', new Date('2027-06-03T23:30:00Z'))).toBe('сегодня');
    // Прошедшие дни в выдаче не встречаются — как дату
    expect(formatDayLabel('2027-06-03', new Date('2027-06-03T23:30:00Z'))).toBe('3 июня');
  });
});

describe('время в часовом поясе компании', () => {
  it('дата и часы: ISO-момент — в московское время', () => {
    expect(companyDate(new Date('2027-06-03T21:30:00Z'))).toBe('2027-06-04');
    expect(formatCompanyClock('2027-06-03T06:05:00.000Z')).toBe('9:05');
    expect(formatCompanyClock('2027-06-03T15:00:00.000Z')).toBe('18:00');
  });
});

describe('сколько осталось до момента', () => {
  it('дни, часы с минутами, только минуты, меньше минуты', () => {
    expect(formatTimeUntil('2027-06-06T08:30:00Z', NOW)).toBe('3 дня');
    expect(formatTimeUntil('2027-06-03T10:45:00Z', NOW)).toBe('2 часа 15 минут');
    expect(formatTimeUntil('2027-06-03T08:50:00Z', NOW)).toBe('20 минут');
    expect(formatTimeUntil('2027-06-03T08:51:00Z', NOW)).toBe('21 минута');
    expect(formatTimeUntil('2027-06-03T08:30:20Z', NOW)).toBe('меньше минуты');
    // Момент уже прошёл — не уходим в минус
    expect(formatTimeUntil('2027-06-03T08:00:00Z', NOW)).toBe('меньше минуты');
  });
});

describe('статус салона', () => {
  it('до открытия, открыт, после закрытия — и когда откроется в следующий раз', () => {
    const today = openDay('2027-06-03');
    const nextOpenAt = '2027-06-04T06:00:00.000Z';

    const before = getSalonOpenStatus(today, nextOpenAt, new Date('2027-06-03T04:00:00Z'));
    expect(before).toEqual({ state: 'opens_today', opensAt: today.opensAt });
    // Время не отрывается от предлога: перед ним неразрывный пробел
    expect(formatOpenStatus(before, new Date('2027-06-03T04:00:00Z'))).toBe(
      `сегодня откроется через 2 часа · в${NBSP}9:00`
    );

    const open = getSalonOpenStatus(today, nextOpenAt, NOW);
    expect(open).toEqual({ state: 'open', closesAt: today.closesAt });
    expect(formatOpenStatus(open, NOW)).toBe(
      `сегодня открыто, закроется через 6 часов 30 минут · в${NBSP}18:00`
    );

    const after = getSalonOpenStatus(today, nextOpenAt, new Date('2027-06-03T16:00:00Z'));
    expect(after).toEqual({ state: 'opens_later', opensAt: nextOpenAt });
    expect(formatOpenStatus(after, new Date('2027-06-03T16:00:00Z'))).toBe(
      `сегодня закрыто, откроется завтра в${NBSP}9:00`
    );
  });

  it('нерабочий день — ближайшее открытие; неизвестно когда — просто «сегодня закрыто»; день не определён — без текста', () => {
    const later = getSalonOpenStatus(closedDay, '2028-01-03T06:00:00.000Z', NOW);
    expect(formatOpenStatus(later, NOW)).toBe(`сегодня закрыто, откроется 3 января в${NBSP}9:00`);

    const closed = getSalonOpenStatus(closedDay, null, NOW);
    expect(closed).toEqual({ state: 'closed' });
    expect(formatOpenStatus(closed, NOW)).toBe('сегодня закрыто');
    // По графику рабочий день, но уже закрылся — а дальше двух недель салон закрыт
    expect(
      getSalonOpenStatus(openDay('2027-06-03'), null, new Date('2027-06-03T16:00:00Z'))
    ).toEqual({ state: 'closed' });
    expect(formatOpenStatus(getSalonOpenStatus(null, null, NOW), NOW)).toBeNull();
  });

  it('до момента меньше минуты — «через минуту»', () => {
    const almostClosed = getSalonOpenStatus(
      openDay('2027-06-03'),
      null,
      new Date('2027-06-03T14:59:40Z')
    );
    expect(formatOpenStatus(almostClosed, new Date('2027-06-03T14:59:40Z'))).toBe(
      `сегодня открыто, закроется через минуту · в${NBSP}18:00`
    );
  });

  it('часы на сегодня одной строкой', () => {
    expect(formatTodayHours(openDay('2027-06-03'))).toBe('9:00–18:00');
    expect(formatTodayHours(closedDay)).toBe('закрыто');
    expect(formatTodayHours(null)).toBeNull();
    expect(formatTodayHours(undefined)).toBeNull();
  });

  it('причина закрытия — для списка салонов в админке', () => {
    expect(formatClosedReason(closedDay)).toBe('Праздник: Новый год');
    expect(formatClosedReason({ ...closedDay, holidayTitle: null })).toBe('Праздничный день');
    expect(formatClosedReason({ ...closedDay, closedKind: 'day_off' })).toBe('Выходной');
    expect(formatClosedReason({ ...closedDay, closedKind: 'vacation' })).toBe(
      'У менеджеров отпуск'
    );
    expect(formatClosedReason({ ...closedDay, closedKind: 'sick' })).toBe(
      'Менеджеры на больничном'
    );
    expect(formatClosedReason({ ...closedDay, closedKind: 'mixed' })).toBe('У менеджеров выходной');
    expect(formatClosedReason(openDay('2027-06-03'))).toBeNull();
  });
});

describe('примечания к графику салона', () => {
  it('праздник: диапазон дней; начавшийся — «до …», заканчивающийся сегодня — «сегодня»', () => {
    const newYear = { title: 'Новый год!', dateFrom: '2026-12-31', dateTo: '2027-01-10' };
    expect(formatHolidayNote(newYear, '2026-12-24')).toBe(
      '31 декабря – 10 января салон закрыт — Новый год!'
    );
    expect(formatHolidayNote({ ...newYear, title: 'Новый год' }, '2027-01-03')).toBe(
      'до 10 января салон закрыт — Новый год'
    );
    expect(
      formatHolidayNote(
        { title: 'День России', dateFrom: '2027-06-07', dateTo: '2027-06-07' },
        '2027-06-07'
      )
    ).toBe('сегодня салон закрыт — День России');
    // Без названия праздника и без даты «сегодня» — просто дни
    expect(formatHolidayNote({ title: null, dateFrom: '2027-06-11', dateTo: '2027-06-11' })).toBe(
      '11 июня салон закрыт'
    );
  });

  it('отступление от графика: закрытый день — с поводом, другой день — с часами работы', () => {
    expect(
      formatDeviationNote({
        kind: 'closed',
        closedKind: 'vacation',
        dateFrom: '2027-06-10',
        dateTo: '2027-06-16',
      })
    ).toBe('10–16 июня салон закрыт — отпуск');
    expect(
      formatDeviationNote({
        kind: 'closed',
        closedKind: 'sick',
        dateFrom: '2027-06-10',
        dateTo: '2027-06-10',
      })
    ).toBe('10 июня салон закрыт — больничный');
    expect(
      formatDeviationNote({
        kind: 'closed',
        closedKind: 'approved_day_off',
        dateFrom: '2027-06-10',
        dateTo: '2027-06-10',
      })
    ).toBe('10 июня салон закрыт — у менеджеров выходной');
    expect(
      formatDeviationNote({
        kind: 'hours',
        startTime: '13:00',
        endTime: '15:30',
        dateFrom: '2027-06-11',
        dateTo: '2027-06-11',
      })
    ).toBe(`11 июня салон работает с${NBSP}13:00 до${NBSP}15:30`);
  });

  it('особые периоды для сайта: действующие сегодня и начинающиеся в ближайшие 10 дней', () => {
    const period = (title: string, dateFrom: string, active = false) => ({
      title,
      dateFrom,
      dateTo: dateFrom,
      weekdays: null,
      saturday: null,
      sunday: null,
      active,
    });

    expect(
      shownTemporaryWorkingHours(
        [
          period('Прошедший', '2027-05-01'),
          period('Действующий', '2027-06-01', true),
          // Ровно через 10 дней — ещё показываем, через 11 — уже нет
          period('Скоро', '2027-06-17'),
          period('Позже', '2027-06-18'),
        ],
        '2027-06-07'
      ).map((item) => item.title)
    ).toEqual(['Действующий', 'Скоро']);
  });
});
