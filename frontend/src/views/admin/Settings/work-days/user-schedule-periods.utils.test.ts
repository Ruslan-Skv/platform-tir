import type { WorkDaySchedulePeriod } from '@/shared/api/crm/admin-work-days';

import {
  addDaysIso,
  describePeriodRange,
  findOverlappingPeriod,
  findSchedulePeriodOn,
  getMoscowTodayIso,
  getSchedulePeriodStatus,
  insertSchedulePeriod,
  periodsAffectPast,
  periodsOverlap,
  sortSchedulePeriods,
  toSchedulePeriodInput,
} from './user-schedule-periods.utils';
import { buildWeeklyScheduleFromLegacy } from './weekly-schedule.utils';

const weekly = (startTime: string) =>
  buildWeeklyScheduleFromLegacy({
    workDayStartTime: startTime,
    workDayEndTime: '18:00',
    workDaysOfWeek: [1, 2, 3, 4, 5],
    gracePeriodMinutes: 10,
  });

const period = (
  id: string | undefined,
  dateFrom: string | null,
  dateTo: string | null,
  startTime: string
): WorkDaySchedulePeriod =>
  // id нет у новых периодов — они ещё не сохранены
  ({ id, dateFrom, dateTo, weeklySchedule: weekly(startTime) }) as unknown as WorkDaySchedulePeriod;

const TODAY = '2026-12-15';

describe('addDaysIso', () => {
  it('переходит через границы месяца и года', () => {
    expect(addDaysIso('2026-12-01', -1)).toBe('2026-11-30');
    expect(addDaysIso('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysIso('2028-02-28', 1)).toBe('2028-02-29');
  });
});

describe('getMoscowTodayIso', () => {
  it('считает дату по Москве, а не по UTC', () => {
    // 01:00 Москвы 2 декабря — это ещё 1 декабря в UTC
    expect(getMoscowTodayIso(new Date('2026-12-01T22:00:00.000Z'))).toBe('2026-12-02');
    expect(getMoscowTodayIso(new Date('2026-12-01T10:00:00.000Z'))).toBe('2026-12-01');
  });
});

describe('описание периода и статус', () => {
  it('описывает границы периода', () => {
    expect(describePeriodRange({ dateFrom: '2026-12-01', dateTo: '2026-12-20' })).toBe(
      'с 01.12.2026 по 20.12.2026'
    );
    expect(describePeriodRange({ dateFrom: '2026-12-01', dateTo: null })).toBe(
      'с 01.12.2026 · бессрочно'
    );
    expect(describePeriodRange({ dateFrom: null, dateTo: null })).toBe(
      'с начала учёта · бессрочно'
    );
  });

  it('определяет действующий, истёкший и будущий периоды (границы включительны)', () => {
    expect(getSchedulePeriodStatus({ dateFrom: '2026-12-01', dateTo: '2026-12-15' }, TODAY)).toBe(
      'current'
    );
    expect(getSchedulePeriodStatus({ dateFrom: TODAY, dateTo: null }, TODAY)).toBe('current');
    expect(getSchedulePeriodStatus({ dateFrom: '2026-12-01', dateTo: '2026-12-14' }, TODAY)).toBe(
      'past'
    );
    expect(getSchedulePeriodStatus({ dateFrom: '2026-12-16', dateTo: null }, TODAY)).toBe('future');
  });

  it('находит период на дату', () => {
    const periods = [
      period('a', '2026-12-01', '2026-12-10', '09:00'),
      period('b', '2026-12-12', null, '10:00'),
    ];
    expect(findSchedulePeriodOn(periods, '2026-12-10')?.id).toBe('a');
    expect(findSchedulePeriodOn(periods, '2026-12-11')).toBeNull();
    expect(findSchedulePeriodOn(periods, '2027-01-01')?.id).toBe('b');
  });
});

describe('sortSchedulePeriods', () => {
  it('ставит «с начала учёта» первым и сортирует по дате начала', () => {
    const sorted = sortSchedulePeriods([
      period('c', '2026-12-12', null, '10:00'),
      period('a', null, '2026-11-30', '09:00'),
      period('b', '2026-12-01', '2026-12-10', '09:00'),
    ]);
    expect(sorted.map((item) => item.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('пересечения периодов', () => {
  it('соседние периоды не пересекаются, а с общим днём — пересекаются', () => {
    expect(
      periodsOverlap(
        { dateFrom: '2026-12-01', dateTo: '2026-12-10' },
        { dateFrom: '2026-12-11', dateTo: null }
      )
    ).toBe(false);
    expect(
      periodsOverlap(
        { dateFrom: '2026-12-01', dateTo: '2026-12-10' },
        { dateFrom: '2026-12-10', dateTo: null }
      )
    ).toBe(true);
  });

  it('ищет пересечение, исключая редактируемый период', () => {
    const a = period('a', '2026-12-01', '2026-12-10', '09:00');
    const b = period('b', '2026-12-12', null, '10:00');
    expect(
      findOverlappingPeriod([a, b], { dateFrom: '2026-12-05', dateTo: '2026-12-15' }, 'a')?.id
    ).toBe('b');
    expect(
      findOverlappingPeriod([a, b], { dateFrom: '2026-12-01', dateTo: '2026-12-10' }, 'a')
    ).toBeNull();
  });
});

describe('insertSchedulePeriod', () => {
  it('обрезает предыдущий бессрочный период накануне даты начала', () => {
    const previous = period('a', null, null, '09:00');
    const result = insertSchedulePeriod([previous], period(undefined, '2026-12-01', null, '10:00'));
    expect(result.conflict).toBeNull();
    expect(result.cutPeriod).toBe(previous);
    expect(result.periods).toEqual([
      { ...previous, dateTo: '2026-11-30' },
      expect.objectContaining({ dateFrom: '2026-12-01', dateTo: null }),
    ]);
  });

  it('возвращает прежний график после окончания временного периода', () => {
    const previous = period('a', null, null, '09:00');
    const result = insertSchedulePeriod(
      [previous],
      period(undefined, '2026-12-10', '2026-12-20', '10:00'),
      {
        returnPrevious: true,
      }
    );
    expect(result.conflict).toBeNull();
    expect(result.periods.map((item) => [item.id, item.dateFrom, item.dateTo])).toEqual([
      ['a', null, '2026-12-09'],
      [undefined, '2026-12-10', '2026-12-20'],
      [undefined, '2026-12-21', null],
    ]);
    expect(result.periods[2]?.weeklySchedule).toEqual(previous.weeklySchedule);
  });

  it('без флага прежний график не возвращается', () => {
    const previous = period('a', null, null, '09:00');
    const result = insertSchedulePeriod(
      [previous],
      period(undefined, '2026-12-10', '2026-12-20', '10:00')
    );
    expect(result.periods).toHaveLength(2);
  });

  it('период в свободном промежутке добавляется без обрезки', () => {
    const a = period('a', '2026-11-01', '2026-11-30', '09:00');
    const result = insertSchedulePeriod(
      [a],
      period(undefined, '2026-12-05', '2026-12-10', '10:00')
    );
    expect(result).toMatchObject({ conflict: null, cutPeriod: null });
    expect(result.periods).toHaveLength(2);
  });

  it('период, пересекающийся не с предыдущим, — конфликт', () => {
    const a = period('a', '2026-11-01', '2026-11-30', '09:00');
    const b = period('b', '2026-12-10', null, '10:00');
    const result = insertSchedulePeriod(
      [a, b],
      period(undefined, '2026-12-01', '2026-12-15', '11:00')
    );
    expect(result.conflict).toBe(b);
  });

  it('период, начинающийся в тот же день, что и существующий, — конфликт', () => {
    const a = period('a', '2026-12-01', null, '09:00');
    const result = insertSchedulePeriod([a], period(undefined, '2026-12-01', null, '10:00'));
    expect(result.conflict).toBe(a);
  });

  it('«с начала учёта» конфликтует с любым существующим периодом', () => {
    const a = period('a', '2026-12-01', null, '09:00');
    expect(insertSchedulePeriod([a], period(undefined, null, null, '10:00')).conflict).toBe(a);
    expect(insertSchedulePeriod([], period(undefined, null, null, '10:00')).conflict).toBeNull();
  });
});

describe('periodsAffectPast', () => {
  it('добавление будущего периода не затрагивает прошлое', () => {
    const before = [period('a', null, null, '09:00')];
    const after = [
      { ...before[0]!, dateTo: '2026-12-15' },
      period(undefined, '2026-12-16', null, '10:00'),
    ];
    expect(periodsAffectPast(before, after, TODAY)).toBe(false);
  });

  it('период с датой начала в прошлом затрагивает прошлое', () => {
    const before = [period('a', null, null, '09:00')];
    const after = [
      { ...before[0]!, dateTo: '2026-12-14' },
      period(undefined, TODAY, null, '10:00'),
    ];
    expect(periodsAffectPast(before, after, TODAY)).toBe(true);
  });

  it('удаление бессрочного периода «с начала учёта» затрагивает прошлое', () => {
    expect(periodsAffectPast([period('a', null, '2026-12-05', '09:00')], [], TODAY)).toBe(true);
    // А также когда после 5 декабря уже действует другой график
    expect(
      periodsAffectPast(
        [period('a', null, '2026-12-05', '09:00'), period('b', '2026-12-06', null, '10:00')],
        [period('b', '2026-12-06', null, '10:00')],
        TODAY
      )
    ).toBe(true);
  });

  it('удаление будущего периода не затрагивает прошлое', () => {
    const before = [
      period('a', null, null, '09:00'),
      period('b', '2026-12-20', '2026-12-25', '10:00'),
    ];
    expect(periodsAffectPast(before, [period('a', null, null, '09:00')], TODAY)).toBe(false);
  });

  it('изменение графика в истёкшем периоде затрагивает прошлое', () => {
    const before = [period('a', '2026-12-01', '2026-12-10', '09:00')];
    const after = [period('a', '2026-12-01', '2026-12-10', '11:00')];
    expect(periodsAffectPast(before, after, TODAY)).toBe(true);
  });

  it('не зависит от порядка ключей в JSON графика', () => {
    const scheduleA = { ...weekly('09:00') };
    const scheduleB = JSON.parse(JSON.stringify(scheduleA)) as typeof scheduleA;
    const before = [{ dateFrom: null, dateTo: null, weeklySchedule: scheduleA }];
    const after = [{ dateFrom: null, dateTo: null, weeklySchedule: scheduleB }];
    expect(periodsAffectPast(before, after, TODAY)).toBe(false);
  });
});

describe('toSchedulePeriodInput', () => {
  it('передаёт только поля API и опускает id у нового периода', () => {
    expect(toSchedulePeriodInput(period('a', '2026-12-01', null, '09:00'))).toEqual({
      id: 'a',
      dateFrom: '2026-12-01',
      dateTo: null,
      weeklySchedule: weekly('09:00'),
    });
    expect(
      toSchedulePeriodInput(period(undefined, '2026-12-01', null, '09:00'))
    ).not.toHaveProperty('id');
  });
});
