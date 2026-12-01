import { Prisma } from '@prisma/client';
import { getEnabledWeekdays, type WeeklySchedule } from './utils/weekly-schedule.types';

export function legacyFieldsFromWeeklySchedule(weekly: WeeklySchedule) {
  const enabledDays = getEnabledWeekdays(weekly);
  const refKey = enabledDays[0]?.toString() ?? '1';
  const ref = weekly[refKey] ?? weekly['1']!;
  return {
    workDayStartTime: ref.startTime,
    workDayEndTime: ref.endTime,
    workDaysOfWeek: enabledDays,
    gracePeriodMinutes: ref.gracePeriodMinutes,
  };
}

export const USER_WORK_SCHEDULE_SELECT = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  role: true,
  officeId: true,
  workDayTrackingEnabled: true,
  // «С начала учёта» (dateFrom = null) идёт первым, дальше периоды по возрастанию даты начала
  workDaySchedulePeriods: {
    orderBy: [
      { dateFrom: { sort: 'asc', nulls: 'first' } },
      { dateTo: { sort: 'asc', nulls: 'last' } },
    ] as Prisma.WorkDayUserSchedulePeriodOrderByWithRelationInput[],
  },
  office: { select: { id: true, name: true } },
} as const;

export const OFFICE_WORK_SCHEDULE_SELECT = {
  id: true,
  name: true,
  prefix: true,
  isActive: true,
  allowedIps: true,
  skipWorkDayIpCheck: true,
  workDayStartTime: true,
  workDayEndTime: true,
  workDaysOfWeek: true,
  gracePeriodMinutes: true,
  workDayWeeklySchedule: true,
} as const;
