import { Prisma, WorkDayRequestType } from '@prisma/client';
import { combineDateAndTime, getTodayDateInTimezone } from '../../../work-schedule/work-day.utils';
import { buildWeeklyScheduleFromLegacy } from '../../../work-schedule/weekly-schedule.types';
import { WorkDayNoShowService } from './work-day-no-show.service';

/** Бессрочный индивидуальный график: проверка не зависит от дня недели запуска теста. */
const periodWith = (startTime: string) => [
  {
    dateFrom: null,
    dateTo: null,
    weeklySchedule: buildWeeklyScheduleFromLegacy({
      workDayStartTime: startTime,
      workDayEndTime: '18:00',
      workDaysOfWeek: [1, 2, 3, 4, 5, 6, 7],
      gracePeriodMinutes: 10,
    }),
  },
];

const user = (id: string, startTime = '09:00') => ({
  id,
  role: 'MANAGER',
  officeId: null,
  workDaySchedulePeriods: periodWith(startTime),
  office: null,
});

function makeHarness(
  rows: {
    users?: ReturnType<typeof user>[];
    openedDays?: Array<{ userId: string }>;
    requests?: Array<{ userId: string; type: WorkDayRequestType; proposedEndTime: string | null }>;
    leaves?: Array<{ userId: string }>;
    events?: Array<{ userId: string }>;
  } = {},
  options: { isEnabled?: boolean; isHoliday?: boolean; trackedRoles?: string[] } = {},
) {
  const today = getTodayDateInTimezone();
  const created: Array<{ userId: string; workDate: Date; expectedStart: string }> = [];
  const prisma = {
    workDaySettings: {
      findUnique: jest.fn(async () => ({
        isEnabled: options.isEnabled ?? true,
        trackedRoles: options.trackedRoles ?? ['MANAGER'],
        defaultGracePeriodMinutes: 10,
      })),
    },
    user: { findMany: jest.fn(async () => rows.users ?? []) },
    workDay: { findMany: jest.fn(async () => rows.openedDays ?? []) },
    workDayRequest: { findMany: jest.fn(async () => rows.requests ?? []) },
    workDayLeave: { findMany: jest.fn(async () => rows.leaves ?? []) },
    workDayNoShowEvent: {
      findMany: jest.fn(async () => rows.events ?? []),
      create: jest.fn(async (args: { data: (typeof created)[number] }) => {
        created.push(args.data);
        return { id: `event-${created.length}` };
      }),
    },
  };
  const holidays = { isHolidayDate: jest.fn(async () => options.isHoliday ?? false) };
  const notify = { onNoShowDetected: jest.fn(async () => undefined) };
  const service = new WorkDayNoShowService(prisma as never, holidays as never, notify as never);

  return {
    today,
    created,
    prisma,
    notify,
    /** 12:00 по Москве: для начала в 09:00 момент невыхода (10:00) давно прошёл. */
    sweep: (time = '12:00') => service.runNoShowSweep(combineDateAndTime(today, time)),
  };
}

describe('WorkDayNoShowService.runNoShowSweep', () => {
  it('уведомляет о сотруднике, чей рабочий день не открыт через 60 минут после начала', async () => {
    const h = makeHarness({ users: [user('u1')] });

    await expect(h.sweep()).resolves.toBe(1);

    expect(h.created).toEqual([{ userId: 'u1', workDate: h.today, expectedStart: '09:00' }]);
    expect(h.notify.onNoShowDetected).toHaveBeenCalledTimes(1);
    expect(h.notify.onNoShowDetected).toHaveBeenCalledWith({
      id: 'event-1',
      userId: 'u1',
      workDate: h.today,
      scheduledStart: '09:00',
      agreedStart: null,
    });
  });

  it('до «начало + 60 минут» сотрудник не считается невыходом', async () => {
    const h = makeHarness({ users: [user('u1')] });

    await expect(h.sweep('09:59')).resolves.toBe(0);

    expect(h.prisma.workDayNoShowEvent.create).not.toHaveBeenCalled();
    expect(h.notify.onNoShowDetected).not.toHaveBeenCalled();
  });

  it('берёт начало из индивидуального графика сотрудника', async () => {
    const h = makeHarness({ users: [user('u1', '12:00')] });

    await expect(h.sweep('12:30')).resolves.toBe(0);
    await expect(h.sweep('13:30')).resolves.toBe(1);
    expect(h.created[0]?.expectedStart).toBe('12:00');
  });

  it('не уведомляет повторно за тот же день', async () => {
    const h = makeHarness({ users: [user('u1')], events: [{ userId: 'u1' }] });

    await expect(h.sweep()).resolves.toBe(0);
    expect(h.prisma.workDayNoShowEvent.create).not.toHaveBeenCalled();
  });

  it('не уведомляет вышедшего сотрудника — даже если день уже закрыт', async () => {
    const h = makeHarness({ users: [user('u1'), user('u2')], openedDays: [{ userId: 'u1' }] });

    await expect(h.sweep()).resolves.toBe(1);
    expect(h.created.map((event) => event.userId)).toEqual(['u2']);
  });

  it('не уведомляет в отпуск, больничный и согласованный выходной', async () => {
    const h = makeHarness({
      users: [user('leave'), user('dayOff'), user('absent')],
      leaves: [{ userId: 'leave' }],
      requests: [{ userId: 'dayOff', type: WorkDayRequestType.DAY_OFF, proposedEndTime: null }],
    });

    await expect(h.sweep()).resolves.toBe(1);
    expect(h.created.map((event) => event.userId)).toEqual(['absent']);
  });

  it('согласованный «прийти попозже» переносит момент невыхода на согласованное время', async () => {
    const rows = {
      users: [user('u1')],
      requests: [
        {
          userId: 'u1',
          type: WorkDayRequestType.LATE_ARRIVAL,
          proposedEndTime: '14:00',
        },
      ],
    };

    const early = makeHarness(rows);
    await expect(early.sweep('14:30')).resolves.toBe(0);
    expect(early.prisma.workDayNoShowEvent.create).not.toHaveBeenCalled();

    const due = makeHarness(rows);
    await expect(due.sweep('15:00')).resolves.toBe(1);
    expect(due.created[0]?.expectedStart).toBe('14:00');
    expect(due.notify.onNoShowDetected).toHaveBeenCalledWith(
      expect.objectContaining({ scheduledStart: '09:00', agreedStart: '14:00' }),
    );
  });

  it('запрашивает согласование за диапазон дат, накрывающий сегодня', async () => {
    const h = makeHarness({ users: [user('u1')] });

    await h.sweep();

    expect(h.prisma.workDayRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: { in: ['u1'] },
          OR: expect.arrayContaining([
            { type: WorkDayRequestType.DAY_OFF, requestDate: h.today },
            { type: WorkDayRequestType.LATE_ARRIVAL, requestDate: h.today },
            {
              type: { in: [WorkDayRequestType.SICK_LEAVE, WorkDayRequestType.VACATION_LEAVE] },
              requestDate: { lte: h.today },
              requestDateTo: { gte: h.today },
            },
          ]),
        }),
      }),
    );
  });

  it('в праздник никто не считается невыходом', async () => {
    const h = makeHarness({ users: [user('u1')] }, { isHoliday: true });

    await expect(h.sweep()).resolves.toBe(0);
    expect(h.prisma.user.findMany).not.toHaveBeenCalled();
  });

  it('при выключенном учёте рабочего времени ничего не проверяет', async () => {
    const h = makeHarness({ users: [user('u1')] }, { isEnabled: false });

    await expect(h.sweep()).resolves.toBe(0);
    expect(h.prisma.user.findMany).not.toHaveBeenCalled();
  });

  it('проверяет только активных сотрудников отслеживаемых ролей, без суперадмина', async () => {
    const h = makeHarness({ users: [user('u1')] }, { trackedRoles: ['MANAGER', 'SUPER_ADMIN'] });

    await h.sweep();

    expect(h.prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          isActive: true,
          workDayTrackingEnabled: true,
          role: { in: ['MANAGER'] },
        },
      }),
    );
  });

  it('не уведомляет, если событие уже создано другим запуском', async () => {
    const h = makeHarness({ users: [user('u1')] });
    h.prisma.workDayNoShowEvent.create.mockImplementationOnce(async () => {
      throw new Prisma.PrismaClientKnownRequestError('unique', {
        code: 'P2002',
        clientVersion: '5.22.0',
      });
    });

    await expect(h.sweep()).resolves.toBe(0);
    expect(h.notify.onNoShowDetected).not.toHaveBeenCalled();
  });

  it('сбой рассылки одному сотруднику не мешает уведомить остальных', async () => {
    const h = makeHarness({ users: [user('u1'), user('u2')] });
    h.notify.onNoShowDetected.mockRejectedValueOnce(new Error('send failed'));

    await expect(h.sweep()).resolves.toBe(2);
    expect(h.notify.onNoShowDetected).toHaveBeenCalledTimes(2);
  });

  it('ошибка проверки не выбрасывается наружу', async () => {
    const h = makeHarness({ users: [user('u1')] });
    h.prisma.workDay.findMany.mockRejectedValueOnce(new Error('db down'));

    await expect(h.sweep()).resolves.toBe(0);
  });
});
