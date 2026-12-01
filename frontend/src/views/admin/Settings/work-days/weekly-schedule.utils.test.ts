import { buildWeeklyScheduleFromLegacy, describeWeeklySchedule } from './weekly-schedule.utils';

const legacy = (workDaysOfWeek: number[], workDayStartTime = '09:00', workDayEndTime = '18:00') =>
  buildWeeklyScheduleFromLegacy({
    workDayStartTime,
    workDayEndTime,
    workDaysOfWeek,
    gracePeriodMinutes: 10,
  });

describe('describeWeeklySchedule', () => {
  it('описывает стандартную пятидневку', () => {
    expect(describeWeeklySchedule(legacy([1, 2, 3, 4, 5]))).toBe('Пн–Пт 09:00–18:00 · 45 ч');
  });

  it('описывает дни с разным режимом через запятую', () => {
    const schedule = legacy([1, 2, 3, 4, 5, 6]);
    schedule['6'] = { ...schedule['6']!, startTime: '10:00', endTime: '15:00' };
    expect(describeWeeklySchedule(schedule)).toBe('Пн–Пт 09:00–18:00, Сб 10:00–15:00 · 50 ч');
  });

  it('описывает отдельные дни и пустой график', () => {
    expect(describeWeeklySchedule(legacy([2, 4, 6], '10:00', '19:00'))).toBe(
      'Вт, Чт, Сб 10:00–19:00 · 27 ч'
    );
    expect(describeWeeklySchedule(legacy([]))).toBe('Нет рабочих дней');
  });

  it('не склеивает одинаковый режим через день с другим режимом', () => {
    const schedule = legacy([1, 2, 3, 4, 5]);
    schedule['3'] = { ...schedule['3']!, startTime: '10:00', endTime: '15:00' };
    expect(describeWeeklySchedule(schedule)).toBe(
      'Пн–Вт 09:00–18:00, Ср 10:00–15:00, Чт–Пт 09:00–18:00 · 41 ч'
    );
  });
});
