import { getMeasurementDates } from './measurement-dates';

describe('getMeasurementDates', () => {
  it('семь дней начиная с сегодняшнего — вместе с субботой и воскресеньем', () => {
    // среда, 16 декабря 2026
    const dates = getMeasurementDates(new Date(2026, 11, 16, 15, 0));

    expect(dates.map((date) => date.value)).toEqual([
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
    ]);
    expect(dates.map((date) => date.weekday)).toEqual([
      'сегодня',
      'завтра',
      'пт',
      'сб',
      'вс',
      'пн',
      'вт',
    ]);
  });

  it('месяц — в первой пилюле и там, где он сменился', () => {
    // вторник, 29 декабря: ряд переходит границу года
    const dates = getMeasurementDates(new Date(2026, 11, 29, 12, 0));

    expect(dates.map((date) => date.showMonth)).toEqual([
      true,
      false,
      false,
      true,
      false,
      false,
      false,
    ]);
    expect(dates[3]).toMatchObject({ value: '2027-01-01', month: 'янв' });
  });

  it('дата — по местному времени: рано утром первым идёт тот же день', () => {
    // суббота, 01:00 по местному времени — в UTC+3 это ещё пятница, 22:00
    const dates = getMeasurementDates(new Date(2026, 11, 12, 1, 0));

    expect(dates.map((date) => date.value)).toEqual([
      '2026-12-12',
      '2026-12-13',
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
    ]);
  });

  it('части пилюли — из одной даты, полное название — для скринридера', () => {
    const [today, tomorrow, third] = getMeasurementDates(new Date(2026, 11, 16));

    expect(today).toMatchObject({ weekday: 'сегодня', day: 16, month: 'дек' });
    expect(today.longLabel).toBe('сегодня, среда, 16 декабря');
    expect(tomorrow.longLabel).toBe('завтра, четверг, 17 декабря');
    expect(third).toMatchObject({ weekday: 'пт', day: 18 });
    expect(third.longLabel).toBe('пятница, 18 декабря');
  });
});
