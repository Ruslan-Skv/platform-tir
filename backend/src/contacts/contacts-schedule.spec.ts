import { WorkDayLeaveType, WorkDayRequestStatus, WorkDayRequestType } from '@prisma/client';
import { findPeriodOn } from '../common/utils/effective-periods.helper';
import type { WeeklySchedule } from '../work-schedule/weekly-schedule.types';
import {
  closedSalonDay,
  collectScheduleDeviations,
  findNextOpenAt,
  isoDate,
  managerWorkDay,
  parseWorkingHoursInterval,
  resolveEmployeeDay,
  resolveLinesDay,
  resolveSalonDay,
  salonWeeklySchedule,
  scheduleManagers,
  upcomingHolidays,
  weeklyScheduleLines,
  type ScheduleData,
  type ScheduleEmployee,
  type ScheduleHoliday,
  type SalonManagerSource,
} from './contacts-schedule';

/** День «ГГГГ-ММ-ДД» — UTC-полночь, как даты @db.Date из базы. */
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
/** Понедельник. */
const MONDAY = day('2027-06-07');

const office = {
  workDayStartTime: '09:00',
  workDayEndTime: '18:00',
  workDaysOfWeek: [1, 2, 3, 4, 5],
  gracePeriodMinutes: 10,
  workDayWeeklySchedule: null,
};

const emptyData = (): ScheduleData => ({
  settings: { defaultGracePeriodMinutes: 10 },
  holidays: [],
  leaves: [],
  requests: [],
});

/**
 * Сотрудник офиса; с weeklySchedule — бессрочный период индивидуального графика. По умолчанию
 * с включённым учётом времени — так график салона считается по нему.
 */
function employee(
  id: string,
  weeklySchedule?: Record<string, unknown>,
  tracked = true,
): ScheduleEmployee {
  return {
    id,
    user: {
      workDaySchedulePeriods: weeklySchedule
        ? [{ dateFrom: null, dateTo: null, weeklySchedule }]
        : [],
    },
    office,
    tracked,
  };
}

function request(
  userId: string,
  type: WorkDayRequestType,
  requestDate: string,
  extra: Partial<ScheduleData['requests'][number]> = {},
) {
  return {
    userId,
    type,
    status: WorkDayRequestStatus.APPROVED,
    requestDate: day(requestDate),
    requestDateTo: null,
    proposedEndTime: null,
    ...extra,
  };
}

const holiday = (title: string | null, dateFrom: string, dateTo: string): ScheduleHoliday => ({
  title,
  dateFrom: day(dateFrom),
  dateTo: day(dateTo),
});

const working = (startTime: string, endTime: string) => ({
  enabled: true,
  startTime,
  endTime,
  gracePeriodMinutes: 10,
});
const dayOff = () => ({ ...working('09:00', '18:00'), enabled: false });

describe('weeklyScheduleLines', () => {
  const weekly = (entries: Array<[boolean, string, string]>) =>
    Object.fromEntries(
      entries.map(([enabled, startTime, endTime], index) => [
        String(index + 1),
        { enabled, startTime, endTime, gracePeriodMinutes: 10 },
      ]),
    ) as WeeklySchedule;
  const lines = (entries: Array<[boolean, string, string]>, adjacentOnly = false) =>
    weeklyScheduleLines(weekly(entries), { adjacentOnly });

  it('будни одним режимом — одной строкой, выходные — одной', () => {
    expect(
      lines([
        [true, '09:00', '18:00'],
        [true, '09:00', '18:00'],
        [true, '09:00', '18:00'],
        [true, '09:00', '18:00'],
        [true, '09:00', '18:00'],
        [false, '09:00', '18:00'],
        [false, '09:00', '18:00'],
      ]),
    ).toEqual(['пн-пт: 9-18', 'сб-вс: выходной']);
  });

  it('суббота с другим режимом — своя строка; минуты показываются, только если они не нулевые', () => {
    expect(
      lines([
        [true, '09:30', '18:00'],
        [true, '09:30', '18:00'],
        [true, '09:30', '18:00'],
        [true, '09:30', '18:00'],
        [true, '09:30', '18:00'],
        [true, '10:00', '15:00'],
        [false, '10:00', '15:00'],
      ]),
    ).toEqual(['пн-пт: 9:30-18', 'сб: 10-15', 'вс: выходной']);
  });

  it('дни с одинаковым режимом собираются вместе, даже если не идут подряд', () => {
    expect(
      lines([
        [false, '10:00', '19:00'],
        [true, '10:00', '19:00'],
        [true, '10:00', '19:00'],
        [true, '10:00', '19:00'],
        [true, '10:00', '19:00'],
        [true, '10:00', '19:00'],
        [false, '10:00', '19:00'],
      ]),
    ).toEqual(['пн, вс: выходной', 'вт-сб: 10-19']);
  });

  it('adjacentOnly — объединяются только дни подряд, график остаётся в порядке дней недели', () => {
    const apart: Array<[boolean, string, string]> = [
      [false, '10:00', '19:00'],
      [true, '10:00', '19:00'],
      [true, '10:00', '19:00'],
      [true, '10:00', '19:00'],
      [true, '10:00', '19:00'],
      [true, '10:00', '19:00'],
      [false, '10:00', '19:00'],
    ];
    expect(lines(apart, true)).toEqual(['пн: выходной', 'вт-сб: 10-19', 'вс: выходной']);
  });
});

describe('parseWorkingHoursInterval', () => {
  it('разбирает время в привычной записи', () => {
    expect(parseWorkingHoursInterval('пн-пт: 11-19')).toEqual({
      startTime: '11:00',
      endTime: '19:00',
    });
    expect(parseWorkingHoursInterval('сб: 12:30-16')).toEqual({
      startTime: '12:30',
      endTime: '16:00',
    });
    expect(parseWorkingHoursInterval('9:00 - 18:00')).toEqual({
      startTime: '09:00',
      endTime: '18:00',
    });
  });

  it('выходной, пустая строка, неверное или перевёрнутое время — null', () => {
    expect(parseWorkingHoursInterval('вс: выходной')).toBeNull();
    expect(parseWorkingHoursInterval('')).toBeNull();
    expect(parseWorkingHoursInterval(null)).toBeNull();
    expect(parseWorkingHoursInterval('25:00-26:00')).toBeNull();
    expect(parseWorkingHoursInterval('19-11')).toBeNull();
  });
});

describe('день салона по строкам ручного режима', () => {
  const lines = {
    weekdays: 'пн-пт: 11-19',
    saturday: 'сб: выходной',
    sunday: null,
  };
  const dayFor = (date: Date) => resolveLinesDay(lines, date);

  it('будни — по строке weekdays; время — в часовом поясе компании', () => {
    expect(resolveLinesDay(lines, MONDAY)).toEqual(
      expect.objectContaining({
        date: '2027-06-07',
        isOpen: true,
        opensAt: '2027-06-07T08:00:00.000Z',
        closesAt: '2027-06-07T16:00:00.000Z',
      }),
    );
  });

  it('суббота и воскресенье — закрыто', () => {
    expect(resolveLinesDay(lines, day('2027-06-12'))).toEqual(
      expect.objectContaining({ isOpen: false, closedKind: 'day_off' }),
    );
    expect(resolveLinesDay(lines, day('2027-06-13'))?.isOpen).toBe(false);
  });

  it('строка без интервала («по записи») — не определить', () => {
    expect(resolveLinesDay({ ...lines, weekdays: 'по записи' }, MONDAY)).toBeNull();
  });

  it('следующее открытие после пятницы — понедельник', () => {
    expect(findNextOpenAt(dayFor, day('2027-06-11'))).toBe('2027-06-14T08:00:00.000Z');
  });

  it('закрытый день целиком — с поводом и названием праздника', () => {
    expect(closedSalonDay(MONDAY, 'holiday', 'Новый год')).toEqual({
      date: '2027-06-07',
      isOpen: false,
      opensAt: null,
      closesAt: null,
      closedKind: 'holiday',
      holidayTitle: 'Новый год',
      managers: [],
    });
  });
});

describe('день сотрудника', () => {
  it('рабочий день по графику офиса', () => {
    expect(resolveEmployeeDay(employee('u1'), MONDAY, emptyData())).toEqual({
      isWorking: true,
      offKind: null,
      startTime: '09:00',
      endTime: '18:00',
      late: false,
      earlyLeave: false,
      ownSchedule: false,
    });
  });

  it('согласованный поздний выход сдвигает начало дня', () => {
    const data = emptyData();
    data.requests = [
      request('u1', WorkDayRequestType.LATE_ARRIVAL, '2027-06-07', { proposedEndTime: '13:00' }),
    ];

    expect(resolveEmployeeDay(employee('u1'), MONDAY, data)).toEqual(
      expect.objectContaining({ isWorking: true, startTime: '13:00', late: true }),
    );
  });

  it('согласованный ранний уход сдвигает конец дня', () => {
    const data = emptyData();
    data.requests = [
      request('u1', WorkDayRequestType.EARLY_LEAVE, '2027-06-07', { proposedEndTime: '15:00' }),
    ];

    expect(resolveEmployeeDay(employee('u1'), MONDAY, data)).toEqual(
      expect.objectContaining({ isWorking: true, endTime: '15:00', earlyLeave: true }),
    );
  });

  it('ещё не согласованная заявка и заявка на другой день не учитываются', () => {
    const data = emptyData();
    data.requests = [
      request('u1', WorkDayRequestType.LATE_ARRIVAL, '2027-06-07', {
        proposedEndTime: '13:00',
        status: WorkDayRequestStatus.PENDING,
      }),
      request('u1', WorkDayRequestType.DAY_OFF, '2027-06-08'),
    ];

    expect(resolveEmployeeDay(employee('u1'), MONDAY, data)).toEqual(
      expect.objectContaining({ isWorking: true, startTime: '09:00', late: false }),
    );
  });

  it('время позднего выхода раньше графика — не поздний выход', () => {
    const data = emptyData();
    data.requests = [
      request('u1', WorkDayRequestType.LATE_ARRIVAL, '2027-06-07', { proposedEndTime: '08:00' }),
    ];

    expect(resolveEmployeeDay(employee('u1'), MONDAY, data)).toEqual(
      expect.objectContaining({ isWorking: true, startTime: '09:00', late: false }),
    );
  });

  it('согласованный плавающий выходной', () => {
    const data = emptyData();
    data.requests = [request('u1', WorkDayRequestType.DAY_OFF, '2027-06-07')];

    expect(resolveEmployeeDay(employee('u1'), MONDAY, data)).toEqual(
      expect.objectContaining({ isWorking: false, offKind: 'approved_day_off' }),
    );
  });

  it('выходной по графику и праздник', () => {
    expect(resolveEmployeeDay(employee('u1'), day('2027-06-12'), emptyData())).toEqual(
      expect.objectContaining({ isWorking: false, offKind: 'day_off' }),
    );

    const data = emptyData();
    data.holidays = [holiday('День России', '2027-06-07', '2027-06-07')];
    expect(resolveEmployeeDay(employee('u1'), MONDAY, data)).toEqual(
      expect.objectContaining({ isWorking: false, offKind: 'holiday' }),
    );
  });

  it('отпуск и больничный — по отметке суперадмина и по согласованной заявке', () => {
    const data = emptyData();
    data.leaves = [
      {
        userId: 'u1',
        type: WorkDayLeaveType.VACATION,
        dateFrom: day('2027-06-01'),
        dateTo: day('2027-06-15'),
      },
    ];
    expect(resolveEmployeeDay(employee('u1'), MONDAY, data)).toEqual(
      expect.objectContaining({ isWorking: false, offKind: 'vacation' }),
    );

    data.leaves = [];
    data.requests = [
      request('u1', WorkDayRequestType.SICK_LEAVE, '2027-06-05', {
        requestDateTo: day('2027-06-09'),
      }),
    ];
    expect(resolveEmployeeDay(employee('u1'), MONDAY, data)).toEqual(
      expect.objectContaining({ isWorking: false, offKind: 'sick' }),
    );
  });

  it('индивидуальный график: свои дни и время', () => {
    const own = employee('u1', {
      '1': dayOff(),
      '2': working('10:00', '19:00'),
      '3': working('10:00', '19:00'),
      '4': working('10:00', '19:00'),
      '5': working('10:00', '19:00'),
      '6': working('10:00', '19:00'),
      '7': dayOff(),
    });

    expect(resolveEmployeeDay(own, MONDAY, emptyData())).toEqual(
      expect.objectContaining({ isWorking: false, offKind: 'day_off', ownSchedule: true }),
    );
    expect(resolveEmployeeDay(own, day('2027-06-08'), emptyData())).toEqual(
      expect.objectContaining({
        isWorking: true,
        startTime: '10:00',
        endTime: '19:00',
        ownSchedule: true,
      }),
    );
  });
});

describe('день салона', () => {
  it('без менеджеров — по графику офиса', () => {
    expect(resolveSalonDay({ date: MONDAY, office, managers: [], data: emptyData() })).toEqual(
      expect.objectContaining({
        isOpen: true,
        opensAt: '2027-06-07T06:00:00.000Z',
        closesAt: '2027-06-07T15:00:00.000Z',
        closedKind: null,
      }),
    );
  });

  it('менеджер без привязки считается работающим по графику офиса', () => {
    // Учёта времени нет ни у одного менеджера — считаются все
    const result = resolveSalonDay({
      date: MONDAY,
      office,
      managers: [{ id: 'm1', employee: null }],
      data: emptyData(),
    });

    expect(result.isOpen).toBe(true);
    expect(result.managers[0]).toEqual(
      expect.objectContaining({ managerId: 'm1', employeeId: null, isWorking: false }),
    );
  });

  it('салон открыт, пока работает хоть один менеджер: поздний выход одного не сдвигает открытие', () => {
    const data = emptyData();
    data.requests = [
      request('u1', WorkDayRequestType.LATE_ARRIVAL, '2027-06-07', { proposedEndTime: '13:00' }),
      request('u2', WorkDayRequestType.DAY_OFF, '2027-06-07'),
    ];
    const result = resolveSalonDay({
      date: MONDAY,
      office,
      managers: [
        { id: 'm1', employee: employee('u1') },
        { id: 'm2', employee: employee('u2') },
        { id: 'm3', employee: employee('u3') },
      ],
      data,
    });

    expect(result).toEqual(
      expect.objectContaining({
        isOpen: true,
        opensAt: '2027-06-07T06:00:00.000Z',
        closesAt: '2027-06-07T15:00:00.000Z',
      }),
    );
    expect(result.managers.map((m) => [m.managerId, m.isWorking, m.startTime, m.offKind])).toEqual([
      ['m1', true, '13:00', null],
      ['m2', false, null, 'approved_day_off'],
      ['m3', true, '09:00', null],
    ]);
  });

  it('единственный менеджер приходит позже — салон открывается позже; уходит раньше — закрывается раньше', () => {
    const data = emptyData();
    data.requests = [
      request('u1', WorkDayRequestType.LATE_ARRIVAL, '2027-06-07', { proposedEndTime: '13:00' }),
      request('u1', WorkDayRequestType.EARLY_LEAVE, '2027-06-07', { proposedEndTime: '16:00' }),
    ];

    expect(
      resolveSalonDay({
        date: MONDAY,
        office,
        managers: [{ id: 'm1', employee: employee('u1') }],
        data,
      }),
    ).toEqual(
      expect.objectContaining({
        isOpen: true,
        opensAt: '2027-06-07T10:00:00.000Z',
        closesAt: '2027-06-07T13:00:00.000Z',
      }),
    );
  });

  it('индивидуальный график менеджера расширяет часы салона', () => {
    const own = employee('u1', {
      '1': working('10:00', '19:00'),
      '2': working('10:00', '19:00'),
      '3': working('10:00', '19:00'),
      '4': working('10:00', '19:00'),
      '5': working('10:00', '19:00'),
      '6': working('10:00', '19:00'),
      '7': dayOff(),
    });
    const result = resolveSalonDay({
      date: MONDAY,
      office,
      // Второй менеджер работает по графику офиса (9-18)
      managers: [
        { id: 'm1', employee: own },
        { id: 'm2', employee: employee('u2') },
      ],
      data: emptyData(),
    });

    expect(result).toEqual(
      expect.objectContaining({
        opensAt: '2027-06-07T06:00:00.000Z',
        closesAt: '2027-06-07T16:00:00.000Z',
      }),
    );
  });

  it('когда все менеджеры не работают — салон закрыт; следующее открытие — следующий рабочий день', () => {
    const data = emptyData();
    data.requests = [
      request('u1', WorkDayRequestType.DAY_OFF, '2027-06-07'),
      request('u2', WorkDayRequestType.DAY_OFF, '2027-06-07'),
    ];
    const args = {
      office,
      managers: [
        { id: 'm1', employee: employee('u1') },
        { id: 'm2', employee: employee('u2') },
      ],
      data,
    };

    expect(resolveSalonDay({ ...args, date: MONDAY })).toEqual(
      expect.objectContaining({ isOpen: false, closedKind: 'approved_day_off', opensAt: null }),
    );
    expect(findNextOpenAt((date) => resolveSalonDay({ ...args, date }), MONDAY)).toBe(
      '2027-06-08T06:00:00.000Z',
    );
  });

  it('праздник закрывает салон, даже когда менеджеры не привязаны; после праздников — рабочий день', () => {
    const data = emptyData();
    data.holidays = [holiday('Новый год', '2027-06-07', '2027-06-08')];
    const dayFor = (date: Date) =>
      resolveSalonDay({ date, office, managers: [{ id: 'm1', employee: null }], data });

    expect(dayFor(MONDAY)).toEqual(
      expect.objectContaining({ isOpen: false, closedKind: 'holiday', holidayTitle: 'Новый год' }),
    );
    expect(findNextOpenAt(dayFor, MONDAY)).toBe('2027-06-09T06:00:00.000Z');
  });
});

/** График единственного менеджера салона: пн и вс — выходные, вт-пт 10:15-17:30, сб 12-16. */
const ownWeekly = {
  '1': dayOff(),
  '2': working('10:15', '17:30'),
  '3': working('10:15', '17:30'),
  '4': working('10:15', '17:30'),
  '5': working('10:15', '17:30'),
  '6': working('12:00', '16:00'),
  '7': dayOff(),
};

/** Недельный график салона строками сайта — «пн: выходной», «вт-пт: 10:15-17:30» — как в ответе API. */
function salonLines(
  managers: Array<{ id: string; employee: ScheduleEmployee | null }>,
  data = emptyData(),
) {
  return weeklyScheduleLines(salonWeeklySchedule({ office, managers, data, date: MONDAY }), {
    adjacentOnly: true,
  });
}

describe('недельный график салона', () => {
  it('без менеджеров — график офиса', () => {
    expect(salonLines([])).toEqual(['пн-пт: 9-18', 'сб-вс: выходной']);
  });

  it('с единственным менеджером — его индивидуальный график, а не график офиса', () => {
    expect(salonLines([{ id: 'm1', employee: employee('u1', ownWeekly) }])).toEqual([
      'пн: выходной',
      'вт-пт: 10:15-17:30',
      'сб: 12-16',
      'вс: выходной',
    ]);
  });

  it('несколько менеджеров — объединение часов: с самого раннего прихода до самого позднего ухода', () => {
    // Второй менеджер работает по графику офиса (пн-пт 9-18)
    expect(
      salonLines([
        { id: 'm1', employee: employee('u1', ownWeekly) },
        { id: 'm2', employee: employee('u2') },
      ]),
    ).toEqual(['пн-пт: 9-18', 'сб: 12-16', 'вс: выходной']);
  });

  it('заявки и отпуска график не меняют — они попадают только в отступления', () => {
    const data = emptyData();
    data.requests = [request('u1', WorkDayRequestType.DAY_OFF, '2027-06-08')];
    data.leaves = [
      {
        userId: 'u1',
        type: WorkDayLeaveType.VACATION,
        dateFrom: day('2027-06-07'),
        dateTo: day('2027-06-30'),
      },
    ];

    expect(salonLines([{ id: 'm1', employee: employee('u1', ownWeekly) }], data)).toEqual([
      'пн: выходной',
      'вт-пт: 10:15-17:30',
      'сб: 12-16',
      'вс: выходной',
    ]);
  });

  it('соседние выходные — одной строкой, даже если в графике менеджера у них записано разное время', () => {
    expect(
      salonLines([
        {
          id: 'm1',
          employee: employee('u1', {
            '1': working('10:15', '17:30'),
            '2': working('10:15', '17:30'),
            '3': working('10:15', '17:30'),
            '4': working('10:15', '17:30'),
            '5': working('10:15', '17:30'),
            '6': { ...working('11:00', '19:00'), enabled: false },
            '7': { ...working('12:00', '16:00'), enabled: false },
          }),
        },
      ]),
    ).toEqual(['пн-пт: 10:15-17:30', 'сб-вс: выходной']);
  });
});

describe('менеджеры, по которым считается график салона', () => {
  /** Офис «Книповича»: пн-пт 11-19, сб 12-16, вс 9-18 — шире, чем салон работает на деле */
  const knipovich = {
    ...office,
    workDayWeeklySchedule: {
      '1': working('11:00', '19:00'),
      '2': working('11:00', '19:00'),
      '3': working('11:00', '19:00'),
      '4': working('11:00', '19:00'),
      '5': working('11:00', '19:00'),
      '6': working('12:00', '16:00'),
      '7': working('09:00', '18:00'),
    },
  };
  /** График пн-пт с указанными часами; saturday — ещё и сб 12-16 */
  const weekdays = (startTime: string, endTime: string, saturday = false) => ({
    '1': working(startTime, endTime),
    '2': working(startTime, endTime),
    '3': working(startTime, endTime),
    '4': working(startTime, endTime),
    '5': working(startTime, endTime),
    '6': saturday ? working('12:00', '16:00') : dayOff(),
    '7': dayOff(),
  });
  /** Ольга: учёт времени включён, свой график — пн-пт 12-19, сб 12-16 */
  const olga: SalonManagerSource = {
    id: 'm1',
    employee: employee('u1', weekdays('12:00', '19:00', true)),
  };
  /** Татьяна: учёт времени выключен, свой график — пн-пт 10:20-17:20 */
  const tatiana: SalonManagerSource = {
    id: 'm2',
    employee: employee('u2', weekdays('10:20', '17:20'), false),
  };
  /** Менеджер без привязки к аккаунту */
  const unbound: SalonManagerSource = { id: 'm3', employee: null };
  const lines = (managers: SalonManagerSource[]) =>
    weeklyScheduleLines(
      salonWeeklySchedule({ office: knipovich, managers, data: emptyData(), date: MONDAY }),
      { adjacentOnly: true },
    );

  it('недельный график — по менеджерам с учётом времени; без учёта и без привязки не влияют', () => {
    // По всем было бы «пн-пт: 10:20-19 · сб: 12-16»; по графику офиса — «… · вс: 9-18»
    expect(lines([olga, tatiana])).toEqual(['пн-пт: 12-19', 'сб: 12-16', 'вс: выходной']);
    expect(lines([olga, unbound])).toEqual(['пн-пт: 12-19', 'сб: 12-16', 'вс: выходной']);
    expect(scheduleManagers([tatiana, unbound, olga])).toEqual([olga]);
  });

  it('день салона — по менеджеру с учётом: часы салона — его часы', () => {
    const result = resolveSalonDay({
      date: MONDAY,
      office: knipovich,
      managers: [unbound, tatiana, olga],
      data: emptyData(),
    });

    // Понедельник, 12:00–19:00 по Москве
    expect(result).toEqual(
      expect.objectContaining({
        isOpen: true,
        opensAt: '2027-06-07T09:00:00.000Z',
        closesAt: '2027-06-07T16:00:00.000Z',
      }),
    );
    expect(result.managers.map((m) => m.managerId)).toEqual(['m1']);
  });

  it('заявки и отпуск менеджера без учёта на салон не влияют', () => {
    const args = { date: day('2027-06-08'), office: knipovich, managers: [olga, tatiana] };
    // Вторник: у Татьяны выходной — салон работает; у Ольги отпуск — закрыт
    const tatianaOff = emptyData();
    tatianaOff.requests = [request('u2', WorkDayRequestType.DAY_OFF, '2027-06-08')];
    expect(resolveSalonDay({ ...args, data: tatianaOff })).toEqual(
      expect.objectContaining({ isOpen: true, opensAt: '2027-06-08T09:00:00.000Z' }),
    );

    const olgaOnVacation = emptyData();
    olgaOnVacation.leaves = [
      {
        userId: 'u1',
        type: WorkDayLeaveType.VACATION,
        dateFrom: day('2027-06-08'),
        dateTo: day('2027-06-10'),
      },
    ];
    expect(resolveSalonDay({ ...args, data: olgaOnVacation })).toEqual(
      expect.objectContaining({ isOpen: false, closedKind: 'vacation' }),
    );
  });

  it('примечания к графику — тоже по менеджерам с учётом', () => {
    const data = emptyData();
    // Во вторник выходной у Ольги, в среду — у Татьяны
    data.requests = [
      request('u1', WorkDayRequestType.DAY_OFF, '2027-06-08'),
      request('u2', WorkDayRequestType.DAY_OFF, '2027-06-09'),
    ];

    expect(
      collectScheduleDeviations({
        from: MONDAY,
        office: knipovich,
        managers: [olga, tatiana],
        data,
        isShownSeparately: () => false,
      }),
    ).toEqual([
      {
        kind: 'closed',
        closedKind: 'approved_day_off',
        dateFrom: '2027-06-08',
        dateTo: '2027-06-08',
      },
    ]);
  });

  it('учёта нет ни у одного привязанного менеджера — считаются все, как прежде', () => {
    expect(scheduleManagers([tatiana, unbound])).toEqual([tatiana, unbound]);
    expect(scheduleManagers([unbound])).toEqual([unbound]);
    expect(scheduleManagers([])).toEqual([]);
    // Татьяна — по своему графику, без привязки — по графику офиса
    expect(lines([tatiana, unbound])).toEqual(['пн-пт: 10:20-19', 'сб: 12-16', 'вс: 9-18']);
  });
});

describe('отступления салона от недельного графика на ближайшие дни', () => {
  const julia: SalonManagerSource = { id: 'm1', employee: employee('u1', ownWeekly) };
  /** Среда — «сегодня»; примечания считаются с завтрашнего дня */
  const WEDNESDAY = day('2027-06-09');
  const deviations = (
    data: ScheduleData,
    options: { holidays?: ScheduleHoliday[]; managers?: SalonManagerSource[] } = {},
  ) =>
    collectScheduleDeviations({
      from: WEDNESDAY,
      office,
      managers: options.managers ?? [julia],
      data,
      isShownSeparately: (date) => findPeriodOn(options.holidays ?? [], date) !== null,
    });
  const closed = (dateFrom: string, dateTo: string, closedKind: string) => ({
    kind: 'closed',
    closedKind,
    dateFrom,
    dateTo,
  });
  const hours = (dateFrom: string, dateTo: string, startTime: string, endTime: string) => ({
    kind: 'hours',
    startTime,
    endTime,
    dateFrom,
    dateTo,
  });
  const dayOffOn = (...dates: string[]) =>
    dates.map((date) => request('u1', WorkDayRequestType.DAY_OFF, date));

  it('сегодняшний день и обычные по графику выходные — не в примечаниях', () => {
    const data = emptyData();
    // Сегодня (9 июня) у менеджера выходной; 13 и 14 июня (вс, пн) — выходные по графику
    data.requests = dayOffOn('2027-06-09');

    expect(deviations(data)).toEqual([]);
  });

  it('закрытый рабочий день и день с другими часами — двумя примечаниями', () => {
    const data = emptyData();
    data.requests = [
      ...dayOffOn('2027-06-10'),
      // В пятницу менеджер придёт к 13:00 и уйдёт в 15:00
      request('u1', WorkDayRequestType.LATE_ARRIVAL, '2027-06-11', { proposedEndTime: '13:00' }),
      request('u1', WorkDayRequestType.EARLY_LEAVE, '2027-06-11', { proposedEndTime: '15:00' }),
    ];

    expect(deviations(data)).toEqual([
      closed('2027-06-10', '2027-06-10', 'approved_day_off'),
      hours('2027-06-11', '2027-06-11', '13:00', '15:00'),
    ]);
  });

  it('пока работает другой менеджер с обычными часами — салон работает по графику', () => {
    const data = emptyData();
    data.requests = dayOffOn('2027-06-10');

    // Второй менеджер работает по графику офиса (9-18) — как и салон вместе с ним
    expect(deviations(data, { managers: [julia, { id: 'm2', employee: employee('u2') }] })).toEqual(
      [],
    );
  });

  it('отпуск — одним диапазоном через обычные выходные; рабочий день между выходными разрывает диапазон', () => {
    const vacation = emptyData();
    vacation.leaves = [
      {
        userId: 'u1',
        type: WorkDayLeaveType.VACATION,
        dateFrom: day('2027-06-10'),
        dateTo: day('2027-06-16'),
      },
    ];
    // 10 (чт) и 11 (пт) — отпуск, 12 (сб) и 13 (вс), 14 (пн) — выходные по графику, 15–16 — отпуск
    expect(deviations(vacation)).toEqual([closed('2027-06-10', '2027-06-16', 'vacation')]);

    const split = emptyData();
    // 11 июня (пт) — обычный рабочий день между выходными
    split.requests = dayOffOn('2027-06-10', '2027-06-15');
    expect(deviations(split)).toEqual([
      closed('2027-06-10', '2027-06-10', 'approved_day_off'),
      closed('2027-06-15', '2027-06-15', 'approved_day_off'),
    ]);
  });

  it('праздник — отдельное примечание: в отступления не попадает и разрывает диапазон', () => {
    const data = emptyData();
    data.leaves = [
      {
        userId: 'u1',
        type: WorkDayLeaveType.VACATION,
        dateFrom: day('2027-06-10'),
        dateTo: day('2027-06-16'),
      },
    ];

    // 14 июня (пн) — праздник: отпуск до него и после — двумя диапазонами
    expect(
      deviations(data, { holidays: [holiday('День России', '2027-06-14', '2027-06-14')] }),
    ).toEqual([
      closed('2027-06-10', '2027-06-12', 'vacation'),
      closed('2027-06-15', '2027-06-16', 'vacation'),
    ]);
  });

  it('на завтра и ещё 10 дней: одиннадцатый день уже не показываем', () => {
    const data = emptyData();
    // 19 июня (сб) — десятый день, 22 июня (вт) — тринадцатый
    data.requests = dayOffOn('2027-06-19', '2027-06-22');

    expect(deviations(data)).toEqual([closed('2027-06-19', '2027-06-19', 'approved_day_off')]);
  });
});

describe('праздники вперёд', () => {
  it('действующие в ближайшие 10 дней, включая начавшиеся раньше; по дате начала', () => {
    const holidays = [
      holiday('День России', '2027-06-11', '2027-06-11'),
      holiday('Далёкий', '2027-07-20', '2027-07-21'),
      holiday('Прошедший', '2027-05-01', '2027-06-01'),
      holiday('Длящийся', '2027-06-01', '2027-06-10'),
      // Ровно через 10 дней — ещё показываем, через 11 — уже нет
      holiday('На границе', '2027-06-17', '2027-06-17'),
      holiday('За границей', '2027-06-18', '2027-06-18'),
    ];

    expect(upcomingHolidays(holidays, MONDAY).map((h) => h.title)).toEqual([
      'Длящийся',
      'День России',
      'На границе',
    ]);
    expect(isoDate(new Date('2027-06-07T10:00:00.000Z'))).toBe('2027-06-07');
  });
});

describe('рабочий день менеджера — кружок у имени на сайте', () => {
  /** Понедельник, 11:00 по Москве — внутри рабочего дня офиса (9:00–18:00) */
  const MONDAY_NOON = new Date('2027-06-07T08:00:00.000Z');
  /** 18:00 по Москве — конец рабочего дня по графику офиса */
  const OFFICE_DAY_END = '2027-06-07T15:00:00.000Z';
  /** «Время по Москве» — ISO-момент часов и минут того же понедельника */
  const moscow = (time: string) => new Date(`2027-06-07T${time}`);
  const workDay = (args: Partial<Parameters<typeof managerWorkDay>[0]> = {}) =>
    managerWorkDay({
      employee: employee('u1'),
      isOpen: true,
      today: MONDAY,
      now: MONDAY_NOON,
      data: emptyData(),
      ...args,
    });

  it('день открыт, и рабочий день по графику идёт — на работе; кончается день по графику', () => {
    expect(workDay()).toEqual({ isOpen: true, endsAt: OFFICE_DAY_END });
  });

  it('день не закрыт в системе, но рабочий день по графику кончился — кружок гаснет', () => {
    // Ровно в 18:00 сотрудника уже нет — даже если день в системе всё ещё открыт
    expect(workDay({ now: moscow('15:00:00.000Z') })).toEqual({
      isOpen: false,
      endsAt: OFFICE_DAY_END,
    });
    expect(workDay({ now: moscow('20:00:00.000Z') }).isOpen).toBe(false);
  });

  it('день закрыт в системе или не открывался — не на работе', () => {
    expect(workDay({ isOpen: false })).toEqual({ isOpen: false, endsAt: OFFICE_DAY_END });
  });

  it('согласованный ранний уход кончает день раньше', () => {
    const data = emptyData();
    data.requests = [
      request('u1', WorkDayRequestType.EARLY_LEAVE, '2027-06-07', { proposedEndTime: '15:00' }),
    ];

    expect(workDay({ data })).toEqual({ isOpen: true, endsAt: '2027-06-07T12:00:00.000Z' });
    expect(workDay({ data, now: moscow('12:00:00.000Z') }).isOpen).toBe(false);
  });

  it('по индивидуальному графику сотрудника — его концом', () => {
    const own = employee('u1', {
      '1': working('12:00', '19:00'),
      '2': working('12:00', '19:00'),
      '3': working('12:00', '19:00'),
      '4': working('12:00', '19:00'),
      '5': working('12:00', '19:00'),
      '6': dayOff(),
      '7': dayOff(),
    });

    // 18:00 по графику офиса день уже кончился бы, по своему — ещё идёт до 19:00
    expect(workDay({ employee: own, now: moscow('14:30:00.000Z') })).toEqual({
      isOpen: true,
      endsAt: '2027-06-07T16:00:00.000Z',
    });
  });

  it('в свой выходной, отпуск или праздник графика на день нет — день кончается во время автозакрытия', () => {
    const data = emptyData();
    data.settings.autoCloseTime = '22:00';
    // Понедельник у менеджера с графиком ownWeekly — выходной
    const args = { employee: employee('u1', ownWeekly), data } as const;

    expect(workDay(args)).toEqual({ isOpen: true, endsAt: '2027-06-07T19:00:00.000Z' });
    expect(workDay({ ...args, now: moscow('19:00:00.000Z') }).isOpen).toBe(false);
  });

  it('без времени автозакрытия конец выходного дня не определить — кружок гаснет только закрытием дня', () => {
    expect(workDay({ employee: employee('u1', ownWeekly) })).toEqual({
      isOpen: true,
      endsAt: null,
    });
  });
});
