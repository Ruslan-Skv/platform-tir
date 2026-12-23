import { WorkDayLeaveType, WorkDayRequestStatus, WorkDayRequestType } from '@prisma/client';
import type { WeeklySchedule } from '../work-schedule/weekly-schedule.types';
import {
  closedSalonDay,
  collectScheduleChanges,
  employeeOwnSchedule,
  findNextOpenAt,
  isoDate,
  parseWorkingHoursInterval,
  resolveEmployeeDay,
  resolveLinesDay,
  resolveSalonDay,
  upcomingHolidays,
  weeklyScheduleLines,
  type ScheduleData,
  type ScheduleEmployee,
  type ScheduleHoliday,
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

/** Сотрудник офиса; с weeklySchedule — бессрочный период индивидуального графика. */
function employee(id: string, weeklySchedule?: Record<string, unknown>): ScheduleEmployee {
  return {
    id,
    user: {
      workDaySchedulePeriods: weeklySchedule
        ? [{ dateFrom: null, dateTo: null, weeklySchedule }]
        : [],
    },
    office,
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
  const lines = (entries: Array<[boolean, string, string]>) =>
    weeklyScheduleLines(
      Object.fromEntries(
        entries.map(([enabled, startTime, endTime], index) => [
          String(index + 1),
          { enabled, startTime, endTime, gracePeriodMinutes: 10 },
        ]),
      ) as WeeklySchedule,
    );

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
    expect(employeeOwnSchedule(own, MONDAY, emptyData())).not.toBeNull();
    expect(employeeOwnSchedule(employee('u2'), MONDAY, emptyData())).toBeNull();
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
        { id: 'm3', employee: null },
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
      ['m3', false, null, null],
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
      managers: [
        { id: 'm1', employee: own },
        { id: 'm2', employee: null },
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

describe('отклонения менеджеров от графика на ближайшие дни', () => {
  it('заявки и закрытые дни — списком; обычные выходные, совпадающие с выходными офиса, и праздники — нет', () => {
    const data = emptyData();
    data.requests = [
      request('u1', WorkDayRequestType.LATE_ARRIVAL, '2027-06-07', { proposedEndTime: '13:00' }),
      request('u1', WorkDayRequestType.EARLY_LEAVE, '2027-06-08', { proposedEndTime: '14:00' }),
      request('u2', WorkDayRequestType.DAY_OFF, '2027-06-09'),
      request('u2', WorkDayRequestType.DAY_OFF, '2027-06-10'),
      request('u1', WorkDayRequestType.DAY_OFF, '2027-06-10'),
      // В праздник — не показываем: салон закрыт целиком
      request('u1', WorkDayRequestType.LATE_ARRIVAL, '2027-06-11', { proposedEndTime: '13:00' }),
    ];
    data.holidays = [holiday('День России', '2027-06-11', '2027-06-11')];
    // У второго сотрудника индивидуальный график со вторника по субботу — понедельник у него выходной
    const u2 = employee('u2', {
      '1': dayOff(),
      '2': working('09:00', '18:00'),
      '3': working('09:00', '18:00'),
      '4': working('09:00', '18:00'),
      '5': working('09:00', '18:00'),
      '6': working('09:00', '18:00'),
      '7': dayOff(),
    });

    const changes = collectScheduleChanges({
      from: MONDAY,
      office,
      managers: [
        { id: 'm1', employee: employee('u1') },
        { id: 'm2', employee: u2 },
      ],
      data,
    });

    // В каждый день — сначала первый менеджер, потом второй
    expect(changes).toEqual([
      { date: '2027-06-07', managerId: 'm1', kind: 'late', startTime: '13:00', endTime: null },
      { date: '2027-06-07', managerId: 'm2', kind: 'day_off', startTime: null, endTime: null },
      {
        date: '2027-06-08',
        managerId: 'm1',
        kind: 'early_leave',
        startTime: null,
        endTime: '14:00',
      },
      {
        date: '2027-06-09',
        managerId: 'm2',
        kind: 'approved_day_off',
        startTime: null,
        endTime: null,
      },
      // 10 июня у обоих выходной, непривязанных менеджеров нет — салон закрыт
      {
        date: '2027-06-10',
        managerId: 'm1',
        kind: 'approved_day_off',
        startTime: null,
        endTime: null,
      },
      {
        date: '2027-06-10',
        managerId: 'm2',
        kind: 'approved_day_off',
        startTime: null,
        endTime: null,
      },
      { date: '2027-06-10', managerId: null, kind: 'closed', startTime: null, endTime: null },
      // 11 июня — праздник; 12 и 13 июня — выходные офиса
    ]);
  });
});

describe('праздники вперёд', () => {
  it('действующие в ближайшие пять недель, включая начавшиеся раньше; по дате начала', () => {
    const holidays = [
      holiday('День России', '2027-06-11', '2027-06-11'),
      holiday('Далёкий', '2027-08-20', '2027-08-21'),
      holiday('Прошедший', '2027-05-01', '2027-06-01'),
      holiday('Длящийся', '2027-06-01', '2027-06-10'),
      // Ровно через 35 дней — ещё показываем
      holiday('На границе', '2027-07-12', '2027-07-12'),
    ];

    expect(upcomingHolidays(holidays, MONDAY).map((h) => h.title)).toEqual([
      'Длящийся',
      'День России',
      'На границе',
    ]);
    expect(isoDate(new Date('2027-06-07T10:00:00.000Z'))).toBe('2027-06-07');
  });
});
