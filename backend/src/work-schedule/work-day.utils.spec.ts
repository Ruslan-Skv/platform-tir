import {
  buildWorkDayCalendar,
  combineDateAndTime,
  findSchedulePeriodForDate,
  findSchedulePeriodsOverlap,
  parseIsoDateOrNull,
  resolveDaySchedule,
  resolveNoShowDeadline,
  validateWeeklyScheduleShape,
  type SchedulePeriodSource,
} from './work-day.utils';
import { buildWeeklyScheduleFromLegacy, type WeeklySchedule } from './weekly-schedule.types';

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

const settings = { defaultGracePeriodMinutes: 10 };

const weekly = (startTime: string, endTime: string, gracePeriodMinutes: number): WeeklySchedule =>
  buildWeeklyScheduleFromLegacy({
    workDayStartTime: startTime,
    workDayEndTime: endTime,
    workDaysOfWeek: [1, 2, 3, 4, 5],
    gracePeriodMinutes,
  });

const office = {
  workDayStartTime: '08:00',
  workDayEndTime: '17:00',
  workDaysOfWeek: [1, 2, 3, 4, 5],
  gracePeriodMinutes: 5,
  workDayWeeklySchedule: null,
};

const period = (
  dateFrom: string | null,
  dateTo: string | null,
  startTime: string,
  gracePeriodMinutes = 10,
): SchedulePeriodSource => ({
  dateFrom: dateFrom ? day(dateFrom) : null,
  dateTo: dateTo ? day(dateTo) : null,
  weeklySchedule: weekly(startTime, '18:00', gracePeriodMinutes),
});

describe('findSchedulePeriodForDate', () => {
  const periods = [
    period('2026-12-01', '2026-12-15', '09:00'),
    period('2026-12-20', null, '10:00'),
  ];

  it('берёт период, накрывающий дату, включая обе границы', () => {
    expect(findSchedulePeriodForDate(periods, day('2026-12-01'))).toBe(periods[0]);
    expect(findSchedulePeriodForDate(periods, day('2026-12-15'))).toBe(periods[0]);
    expect(findSchedulePeriodForDate(periods, day('2026-12-20'))).toBe(periods[1]);
    expect(findSchedulePeriodForDate(periods, day('2027-03-10'))).toBe(periods[1]);
  });

  it('вне периодов периода нет', () => {
    expect(findSchedulePeriodForDate(periods, day('2026-11-30'))).toBeNull();
    expect(findSchedulePeriodForDate(periods, day('2026-12-16'))).toBeNull();
    expect(findSchedulePeriodForDate(undefined, day('2026-12-01'))).toBeNull();
  });

  it('период без даты начала действует на любые прошлые даты', () => {
    const legacy = [period(null, '2026-11-30', '09:00')];
    expect(findSchedulePeriodForDate(legacy, day('2020-01-01'))).toBe(legacy[0]);
    expect(findSchedulePeriodForDate(legacy, day('2026-11-30'))).toBe(legacy[0]);
    expect(findSchedulePeriodForDate(legacy, day('2026-12-01'))).toBeNull();
  });
});

describe('resolveDaySchedule по дате', () => {
  // Понедельник: у всех графиков рабочий, поэтому сравниваем время начала и допуск.
  const periods = [
    period('2026-12-01', '2026-12-14', '09:00', 10),
    period('2026-12-20', null, '10:00', 3),
  ];

  it('до первого периода действует график офиса', () => {
    const schedule = resolveDaySchedule(
      { workDaySchedulePeriods: periods },
      office,
      settings,
      day('2026-11-30'),
    );
    expect(schedule).toMatchObject({
      isWorkDay: true,
      startTime: '08:00',
      endTime: '17:00',
      gracePeriodMinutes: 5,
    });
  });

  it('внутри периода действует график этого периода', () => {
    const first = resolveDaySchedule(
      { workDaySchedulePeriods: periods },
      office,
      settings,
      day('2026-12-14'),
    );
    expect(first).toMatchObject({ isWorkDay: true, startTime: '09:00', gracePeriodMinutes: 10 });
    const second = resolveDaySchedule(
      { workDaySchedulePeriods: periods },
      office,
      settings,
      day('2026-12-28'),
    );
    expect(second).toMatchObject({ isWorkDay: true, startTime: '10:00', gracePeriodMinutes: 3 });
  });

  it('между периодами снова график офиса', () => {
    // 2026-12-15 — вторник: первый период закончился 14.12, второй начнётся 20.12
    const last = resolveDaySchedule(
      { workDaySchedulePeriods: periods },
      office,
      settings,
      day('2026-12-14'),
    );
    const gap = resolveDaySchedule(
      { workDaySchedulePeriods: periods },
      office,
      settings,
      day('2026-12-15'),
    );
    expect(last.startTime).toBe('09:00');
    expect(gap).toMatchObject({ isWorkDay: true, startTime: '08:00', gracePeriodMinutes: 5 });
  });

  it('смена графика с даты не меняет расписание на прошлых датах', () => {
    const before = [period(null, null, '09:00')];
    const after = [period(null, '2026-11-30', '09:00'), period('2026-12-01', null, '12:00')];
    const past = day('2026-11-15');
    expect(resolveDaySchedule({ workDaySchedulePeriods: after }, office, settings, past)).toEqual(
      resolveDaySchedule({ workDaySchedulePeriods: before }, office, settings, past),
    );
    expect(
      resolveDaySchedule({ workDaySchedulePeriods: after }, office, settings, day('2026-12-14'))
        .startTime,
    ).toBe('12:00');
  });

  it('без периодов и офиса — график по умолчанию', () => {
    const schedule = resolveDaySchedule(
      { workDaySchedulePeriods: [] },
      null,
      settings,
      day('2026-12-14'),
    );
    expect(schedule).toMatchObject({
      isWorkDay: true,
      startTime: '09:00',
      endTime: '18:00',
      gracePeriodMinutes: 10,
    });
  });

  it('воскресенье нерабочее в любом графике', () => {
    // 2026-12-13 — воскресенье
    const schedule = resolveDaySchedule(
      { workDaySchedulePeriods: periods },
      office,
      settings,
      day('2026-12-13'),
    );
    expect(schedule.isWorkDay).toBe(false);
  });
});

describe('buildWorkDayCalendar', () => {
  const calendarOf = (holidays: string[] = [], periods: SchedulePeriodSource[] = []) =>
    buildWorkDayCalendar({
      user: { workDaySchedulePeriods: periods },
      office,
      settings,
      holidays: new Set(holidays),
    });

  it('рабочие дни месяца — по графику офиса; выходные не рабочие', () => {
    const calendar = calendarOf();
    // Декабрь 2026: вторник 1-го, 23 дня пн–пт
    expect(calendar.workDaysInMonth(day('2026-12-15'))).toBe(23);
    expect(calendar.isWorkDay(day('2026-12-01'))).toBe(true);
    expect(calendar.isWorkDay(day('2026-12-05'))).toBe(false);
    expect(calendar.isWorkDay(day('2026-12-06'))).toBe(false);
    // Число дней месяца — по всему месяцу, февраль 2027 короткий
    expect(calendar.workDaysInMonth(day('2027-02-01'))).toBe(20);
  });

  it('праздник — не рабочий день и не входит в число рабочих дней месяца', () => {
    const calendar = calendarOf(['2026-12-31']);
    expect(calendar.isWorkDay(day('2026-12-31'))).toBe(false);
    expect(calendar.isWorkDay(day('2026-12-30'))).toBe(true);
    expect(calendar.workDaysInMonth(day('2026-12-01'))).toBe(22);
  });

  it('индивидуальный график с даты меняет признак рабочего дня и число рабочих дней месяца', () => {
    const sixDayWeek = weekly('09:00', '18:00', 10);
    for (const key of Object.keys(sixDayWeek)) sixDayWeek[key]!.enabled = key !== '7';
    const calendar = calendarOf(
      [],
      [{ dateFrom: day('2026-12-21'), dateTo: null, weeklySchedule: sixDayWeek }],
    );
    // Суббота 5-го — ещё по графику офиса (выходной), суббота 26-го — уже рабочая
    expect(calendar.isWorkDay(day('2026-12-05'))).toBe(false);
    expect(calendar.isWorkDay(day('2026-12-26'))).toBe(true);
    expect(calendar.isWorkDay(day('2026-12-27'))).toBe(false);
    // Декабрь: 14 дней пн–пт до 21-го + 10 дней пн–сб с 21-го; январь целиком по «пн–сб»
    expect(calendar.workDaysInMonth(day('2026-12-01'))).toBe(24);
    expect(calendar.workDaysInMonth(day('2027-01-01'))).toBe(26);
  });

  it('месяц без рабочих дней — ноль', () => {
    // Февраль 2027 целиком объявлен праздниками
    const holidays = Array.from({ length: 28 }, (_, index) =>
      new Date(Date.UTC(2027, 1, index + 1)).toISOString().slice(0, 10),
    );
    expect(holidays[27]).toBe('2027-02-28');
    expect(calendarOf(holidays).workDaysInMonth(day('2027-02-10'))).toBe(0);
  });
});

describe('resolveNoShowDeadline', () => {
  // Среда 23 декабря 2026: начало в 09:00 по Москве, момент невыхода — 10:00 (07:00 UTC).
  const workDate = day('2026-12-23');
  const workDay = { isWorkDay: true, startTime: '09:00' };
  const at = (time: string) => combineDateAndTime(workDate, time);

  it('наступает через 60 минут после начала рабочего дня', () => {
    expect(resolveNoShowDeadline(at('09:59'), workDate, workDay).isDue).toBe(false);

    const due = resolveNoShowDeadline(at('10:00'), workDate, workDay);
    expect(due.isDue).toBe(true);
    expect(due.deadline.toISOString()).toBe('2026-12-23T07:00:00.000Z');
    expect(due.expectedStart).toBe('09:00');
  });

  it('в выходной по графику невыхода нет', () => {
    const dayOff = { isWorkDay: false, startTime: '09:00' };
    expect(resolveNoShowDeadline(at('12:00'), workDate, dayOff).isDue).toBe(false);
  });

  it('согласованное «прийти попозже» переносит момент на согласованное время прихода', () => {
    expect(resolveNoShowDeadline(at('14:59'), workDate, workDay, '14:00').isDue).toBe(false);

    const due = resolveNoShowDeadline(at('15:00'), workDate, workDay, '14:00');
    expect(due.isDue).toBe(true);
    expect(due.expectedStart).toBe('14:00');
  });

  it('согласованное время раньше графика не сокращает момент невыхода', () => {
    const result = resolveNoShowDeadline(at('09:30'), workDate, workDay, '08:00');
    expect(result.isDue).toBe(false);
    expect(result.expectedStart).toBe('09:00');
  });

  it('проверяет сотрудника по его индивидуальному графику на дату', () => {
    const schedule = resolveDaySchedule(
      { workDaySchedulePeriods: [period('2026-12-01', null, '10:00')] },
      null,
      settings,
      workDate,
    );

    // 10:59 по Москве — ещё не 10:00 + 60 минут
    const result = resolveNoShowDeadline(at('10:59'), workDate, schedule);
    expect(result.isDue).toBe(false);
    expect(result.deadline.toISOString()).toBe('2026-12-23T08:00:00.000Z');
  });
});

describe('findSchedulePeriodsOverlap', () => {
  // Функция возвращает пересекающуюся пару в хронологическом порядке — сравниваем как множество.
  const expectOverlap = (periods: SchedulePeriodSource[]) => {
    const overlap = findSchedulePeriodsOverlap(periods);
    expect(overlap).toHaveLength(2);
    expect(new Set(overlap)).toEqual(new Set(periods));
  };

  it('соседние периоды (конец накануне следующего начала) не пересекаются', () => {
    expect(
      findSchedulePeriodsOverlap([
        period('2026-12-01', '2026-12-14', '09:00'),
        period('2026-12-15', null, '10:00'),
      ]),
    ).toBeNull();
  });

  it('периоды с совпадающим днём пересекаются', () => {
    expectOverlap([
      period('2026-12-01', '2026-12-15', '09:00'),
      period('2026-12-15', null, '10:00'),
    ]);
  });

  it('два бессрочных периода пересекаются', () => {
    expectOverlap([period('2026-12-01', null, '09:00'), period('2026-12-20', null, '10:00')]);
  });

  it('период без даты начала пересекается с любым, начавшимся до его конца', () => {
    expectOverlap([period('2026-12-01', null, '09:00'), period(null, '2026-12-05', '10:00')]);
  });

  it('период без даты начала и поздний период не пересекаются', () => {
    expect(
      findSchedulePeriodsOverlap([
        period(null, '2026-11-30', '09:00'),
        period('2026-12-01', null, '10:00'),
      ]),
    ).toBeNull();
  });

  it('один период и пустой список — без пересечений', () => {
    expect(findSchedulePeriodsOverlap([])).toBeNull();
    expect(findSchedulePeriodsOverlap([period(null, null, '09:00')])).toBeNull();
  });
});

describe('validateWeeklyScheduleShape', () => {
  it('полный график корректен', () => {
    expect(validateWeeklyScheduleShape(weekly('09:00', '18:00', 10))).toBeNull();
  });

  it('допускает отсутствующие дни и поля — они заполняются при нормализации', () => {
    expect(validateWeeklyScheduleShape({})).toBeNull();
    expect(validateWeeklyScheduleShape({ '6': { enabled: true } })).toBeNull();
  });

  it('отклоняет неверное время, допуск и день недели', () => {
    expect(validateWeeklyScheduleShape({ '1': { startTime: '9:00' } })).toContain('ЧЧ:ММ');
    expect(validateWeeklyScheduleShape({ '1': { startTime: '24:00' } })).toContain('ЧЧ:ММ');
    expect(validateWeeklyScheduleShape({ '1': { gracePeriodMinutes: 121 } })).toContain(
      'от 0 до 120',
    );
    expect(validateWeeklyScheduleShape({ '1': { gracePeriodMinutes: 1.5 } })).toContain(
      'от 0 до 120',
    );
    expect(validateWeeklyScheduleShape({ '8': { enabled: true } })).toContain(
      'Недопустимый день недели',
    );
    expect(validateWeeklyScheduleShape([])).toContain('объектом');
  });
});

describe('parseIsoDateOrNull', () => {
  it('парсит дату в полночь UTC и допускает пустое значение', () => {
    expect(parseIsoDateOrNull('2026-12-01')?.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(parseIsoDateOrNull(null)).toBeNull();
    expect(parseIsoDateOrNull(undefined)).toBeNull();
  });

  it('отклоняет неверный формат и несуществующую дату', () => {
    expect(() => parseIsoDateOrNull('01.12.2026')).toThrow('ГГГГ-ММ-ДД');
    expect(() => parseIsoDateOrNull('2026-02-30')).toThrow('Несуществующая дата');
  });
});
