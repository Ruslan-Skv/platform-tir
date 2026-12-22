import { formatWorkingHours, formatWorkingHoursPeriod, getWorkingHoursLines } from './index';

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
