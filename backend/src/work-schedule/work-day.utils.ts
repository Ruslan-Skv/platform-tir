import { WorkDay, WorkDayCloseReason, WorkDayRequestType, WorkDaySettings } from '@prisma/client';

import {
  addDaysUtc,
  type EffectivePeriod,
  findPeriodOn,
  findPeriodsOverlap,
  parseIsoDateOrNull as parsePeriodIsoDate,
} from '../common/utils/effective-periods.helper';
import { MAX_WORK_DAY_RESTARTS_PER_DAY, NO_SHOW_NOTIFY_DELAY_MINUTES } from './work-day.constants';
import {
  type DayScheduleEntry,
  type LegacyScheduleFields,
  WEEKDAY_KEYS,
  type WeeklySchedule,
  buildWeeklyScheduleFromLegacy,
  getEnabledWeekdays,
  normalizeWeeklySchedule,
} from './weekly-schedule.types';

export const WORK_DAY_TIMEZONE = 'Europe/Moscow';

/** Типы запросов за период дней (больничный/отпуск): requestDateTo всегда заполнен. */
export function isWorkDayPeriodRequestType(
  type: WorkDayRequestType,
): type is Extract<WorkDayRequestType, 'SICK_LEAVE' | 'VACATION_LEAVE'> {
  return type === WorkDayRequestType.SICK_LEAVE || type === WorkDayRequestType.VACATION_LEAVE;
}

export interface ResolvedDaySchedule extends DayScheduleEntry {
  isWorkDay: boolean;
}

export function getTodayDateInTimezone(timezone = WORK_DAY_TIMEZONE): Date {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return new Date(`${year}-${month}-${day}T00:00:00.000Z`);
}

export function getDateKeyInTimezone(date: Date, timezone = WORK_DAY_TIMEZONE): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** Можно ли заново открыть вручную завершённый в этот же день рабочий день. */
export function canRestartWorkDay(
  day: Pick<WorkDay, 'closeReason' | 'endedAt' | 'reopenCount'>,
  today: Date,
): boolean {
  if (day.closeReason !== WorkDayCloseReason.MANUAL || !day.endedAt) return false;
  if (getDateKeyInTimezone(day.endedAt) !== getDateKeyInTimezone(today)) return false;
  return day.reopenCount < MAX_WORK_DAY_RESTARTS_PER_DAY;
}

/** Сколько перезапусков рабочего дня ещё доступно сегодня. */
export function remainingRestartsToday(day: Pick<WorkDay, 'reopenCount'> | null): number {
  return MAX_WORK_DAY_RESTARTS_PER_DAY - (day?.reopenCount ?? 0);
}

export function getDayOfWeekInTimezone(timezone = WORK_DAY_TIMEZONE, date?: Date): number {
  const target = date ?? new Date();
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'short',
  }).format(target);
  const map: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };
  return map[weekday] ?? 1;
}

export function parseTimeToMinutes(time: string): number {
  const [h, m] = time.split(':').map((v) => parseInt(v, 10));
  return (h || 0) * 60 + (m || 0);
}

export function combineDateAndTime(
  workDate: Date,
  time: string,
  timezone = WORK_DAY_TIMEZONE,
): Date {
  const dateStr = workDate.toISOString().slice(0, 10);
  const [year, month, day] = dateStr.split('-').map((v) => parseInt(v, 10));
  const minutes = parseTimeToMinutes(time);
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;

  const utcGuess = new Date(Date.UTC(year, month - 1, day, hours, mins, 0, 0));
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(utcGuess);
  const get = (type: string) => parseInt(parts.find((p) => p.type === type)?.value ?? '0', 10);
  const localAsUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  const offset = localAsUtc - utcGuess.getTime();
  return new Date(utcGuess.getTime() - offset);
}

/** Офис: недатированный недельный график (плоские поля + недельный JSON). */
export type OfficeScheduleSource = {
  workDayStartTime?: string | null;
  workDayEndTime?: string | null;
  workDaysOfWeek?: number[];
  gracePeriodMinutes?: number | null;
  workDayWeeklySchedule?: unknown;
};

/** Период индивидуального графика сотрудника: минимум полей для выбора графика на дату. */
export type SchedulePeriodSource = EffectivePeriod & {
  weeklySchedule: unknown;
};

/** Сотрудник: источник графика — периоды индивидуального графика; вне периодов действует график офиса. */
export type UserScheduleSource = {
  workDaySchedulePeriods?: SchedulePeriodSource[];
};

function getLegacyFields(
  source: OfficeScheduleSource,
  defaultGrace: number,
): {
  workDayStartTime: string;
  workDayEndTime: string;
  workDaysOfWeek: number[];
  gracePeriodMinutes: number;
} {
  return {
    workDayStartTime: source.workDayStartTime ?? '09:00',
    workDayEndTime: source.workDayEndTime ?? '18:00',
    workDaysOfWeek:
      source.workDaysOfWeek && source.workDaysOfWeek.length > 0
        ? source.workDaysOfWeek
        : [1, 2, 3, 4, 5],
    gracePeriodMinutes: source.gracePeriodMinutes ?? defaultGrace,
  };
}

/** Период индивидуального графика, действующий на дату. */
export function findSchedulePeriodForDate<T extends SchedulePeriodSource>(
  periods: T[] | undefined | null,
  date: Date,
): T | null {
  return findPeriodOn(periods, date);
}

/** Первая пара пересекающихся периодов одного сотрудника (null — периоды не пересекаются). */
export function findSchedulePeriodsOverlap<T extends SchedulePeriodSource>(
  periods: T[],
): [T, T] | null {
  return findPeriodsOverlap(periods);
}

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Проверка формы недельного графика, присылаемого клиентом: ключи «1»–«7», время HH:mm,
 * допуск 0–120. Отсутствующие дни и поля заполняются при нормализации значениями по умолчанию.
 * Возвращает текст ошибки или null, если график корректен.
 */
export function validateWeeklyScheduleShape(raw: unknown): string | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return 'Недельный график должен быть объектом по дням недели';
  }
  for (const [key, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!WEEKDAY_KEYS.includes(key as (typeof WEEKDAY_KEYS)[number])) {
      return `Недопустимый день недели «${key}» в недельном графике`;
    }
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      return `График дня «${key}» должен быть объектом`;
    }
    const day = entry as Record<string, unknown>;
    if (day.enabled !== undefined && typeof day.enabled !== 'boolean') {
      return `Признак рабочего дня («${key}») должен быть логическим значением`;
    }
    for (const field of ['startTime', 'endTime'] as const) {
      if (
        day[field] !== undefined &&
        (typeof day[field] !== 'string' || !TIME_PATTERN.test(day[field]))
      ) {
        return `Время «${field}» дня «${key}» должно быть в формате ЧЧ:ММ`;
      }
    }
    if (
      day.gracePeriodMinutes !== undefined &&
      (typeof day.gracePeriodMinutes !== 'number' ||
        !Number.isInteger(day.gracePeriodMinutes) ||
        day.gracePeriodMinutes < 0 ||
        day.gracePeriodMinutes > 120)
    ) {
      return `Допуск дня «${key}» должен быть целым числом от 0 до 120`;
    }
  }
  return null;
}

/** Дата ГГГГ-ММ-ДД из запроса; null для пустого значения, иначе выбрасывает ошибку валидации. */
export function parseIsoDateOrNull(value: string | null | undefined): Date | null {
  return parsePeriodIsoDate(value);
}

export function resolveWeeklySchedule(
  user: UserScheduleSource,
  office: OfficeScheduleSource | null,
  settings: Pick<WorkDaySettings, 'defaultGracePeriodMinutes'>,
  date: Date,
): WeeklySchedule {
  const defaultGrace = settings.defaultGracePeriodMinutes;
  const defaultFields: LegacyScheduleFields = {
    workDayStartTime: '09:00',
    workDayEndTime: '18:00',
    workDaysOfWeek: [1, 2, 3, 4, 5],
    gracePeriodMinutes: defaultGrace,
  };
  const period = findSchedulePeriodForDate(user.workDaySchedulePeriods, date);
  if (period) {
    return normalizeWeeklySchedule(period.weeklySchedule, defaultFields);
  }
  if (office) {
    return normalizeWeeklySchedule(
      office.workDayWeeklySchedule,
      getLegacyFields(office, defaultGrace),
    );
  }
  return buildWeeklyScheduleFromLegacy(defaultFields);
}

/** График сотрудника на конкретную дату: индивидуальный период на дату → график офиса → дефолт. */
export function resolveDaySchedule(
  user: UserScheduleSource,
  office: OfficeScheduleSource | null,
  settings: Pick<WorkDaySettings, 'defaultGracePeriodMinutes'>,
  date: Date,
): ResolvedDaySchedule {
  const dayOfWeek = getDayOfWeekInTimezone(WORK_DAY_TIMEZONE, date);
  const weekly = resolveWeeklySchedule(user, office, settings, date);
  const entry = weekly[String(dayOfWeek)] ?? {
    enabled: false,
    startTime: '09:00',
    endTime: '18:00',
    gracePeriodMinutes: settings.defaultGracePeriodMinutes,
  };
  return {
    ...entry,
    isWorkDay: entry.enabled,
  };
}

/** @deprecated Используйте resolveDaySchedule — оставлено для обратной совместимости ответа API */
export function resolveWorkSchedule(
  user: UserScheduleSource,
  office: OfficeScheduleSource | null,
  settings: Pick<WorkDaySettings, 'defaultGracePeriodMinutes'>,
  date: Date,
) {
  const weekly = resolveWeeklySchedule(user, office, settings, date);
  const day = resolveDaySchedule(user, office, settings, date);
  return {
    startTime: day.startTime,
    endTime: day.endTime,
    workDaysOfWeek: getEnabledWeekdays(weekly),
    gracePeriodMinutes: day.gracePeriodMinutes,
    weeklySchedule: weekly,
    today: day,
  };
}

/** Календарь рабочих дней сотрудника по графику: на любую дату месяцев, для которых он построен. */
export interface WorkDayCalendar {
  /** Рабочий ли день: по графику на эту дату и не праздник. */
  isWorkDay(date: Date): boolean;
  /** Сколько в месяце этой даты рабочих дней (по всему месяцу). */
  workDaysInMonth(date: Date): number;
}

/**
 * Календарь рабочих дней сотрудника: день считается рабочим, если он рабочий по графику
 * на саму дату (индивидуальный период → график офиса → понедельник–пятница) и не объявлен
 * праздником — тот же признак, по которому журнал фиксирует прогул.
 * Число рабочих дней считается по всему месяцу, поэтому индивидуальные периоды графика
 * и праздники нужно передать за все месяцы диапазона целиком.
 */
export function buildWorkDayCalendar(input: {
  user: UserScheduleSource;
  office: OfficeScheduleSource | null;
  settings: Pick<WorkDaySettings, 'defaultGracePeriodMinutes'>;
  /** Праздничные дни «ГГГГ-ММ-ДД» за месяцы диапазона. */
  holidays: Set<string>;
}): WorkDayCalendar {
  const { user, office, settings, holidays } = input;
  const isWorkDay = (date: Date) =>
    !holidays.has(date.toISOString().slice(0, 10)) &&
    resolveDaySchedule(user, office, settings, date).isWorkDay;
  /** Месяц «ГГГГ-М» → число рабочих дней: считается один раз на весь месяц. */
  const monthTotals = new Map<string, number>();
  const workDaysInMonth = (date: Date): number => {
    const key = `${date.getUTCFullYear()}-${date.getUTCMonth()}`;
    const cached = monthTotals.get(key);
    if (cached !== undefined) return cached;
    let count = 0;
    const month = date.getUTCMonth();
    for (
      let day = new Date(Date.UTC(date.getUTCFullYear(), month, 1));
      day.getUTCMonth() === month;
      day = addDaysUtc(day, 1)
    ) {
      if (isWorkDay(day)) count += 1;
    }
    monthTotals.set(key, count);
    return count;
  };
  return { isWorkDay, workDaysInMonth };
}

export function isMobileUserAgent(userAgent: string | undefined): boolean {
  if (!userAgent) return false;
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(userAgent);
}

export function extractClientIp(
  forwardedFor: string | string[] | undefined,
  realIp: string | undefined,
  remoteAddress: string | undefined,
): string | null {
  if (typeof forwardedFor === 'string' && forwardedFor.length > 0) {
    return forwardedFor.split(',')[0]?.trim() ?? null;
  }
  if (Array.isArray(forwardedFor) && forwardedFor.length > 0) {
    return forwardedFor[0]?.split(',')[0]?.trim() ?? null;
  }
  if (realIp) return realIp;
  if (remoteAddress) return remoteAddress.replace('::ffff:', '');
  return null;
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    const n = parseInt(part, 10);
    if (Number.isNaN(n) || n < 0 || n > 255) return null;
    value = (value << 8) + n;
  }
  return value >>> 0;
}

export function isIpAllowed(clientIp: string | null, allowedIps: string[]): boolean {
  if (!clientIp) return false;
  if (allowedIps.length === 0) return false;
  const normalizedClient = clientIp.replace('::ffff:', '');

  for (const allowed of allowedIps) {
    const trimmed = allowed.trim();
    if (!trimmed) continue;
    if (trimmed === normalizedClient) return true;

    if (trimmed.includes('/')) {
      const [network, prefixStr] = trimmed.split('/');
      const prefix = parseInt(prefixStr ?? '', 10);
      const networkInt = ipv4ToInt(network);
      const clientInt = ipv4ToInt(normalizedClient);
      if (networkInt !== null && clientInt !== null && !Number.isNaN(prefix) && prefix >= 0) {
        const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
        if ((networkInt & mask) === (clientInt & mask)) return true;
      }
    }
  }
  return false;
}

export function calculateLateMinutes(
  startedAt: Date,
  workDate: Date,
  schedule: Pick<ResolvedDaySchedule, 'startTime' | 'gracePeriodMinutes'>,
  timezone = WORK_DAY_TIMEZONE,
): number {
  const scheduledStart = combineDateAndTime(workDate, schedule.startTime, timezone);
  const graceMs = schedule.gracePeriodMinutes * 60_000;
  const diff = startedAt.getTime() - scheduledStart.getTime() - graceMs;
  if (diff <= 0) return 0;
  return Math.ceil(diff / 60_000);
}

export function calculateEarlyLeaveMinutes(
  endedAt: Date,
  workDate: Date,
  schedule: Pick<ResolvedDaySchedule, 'endTime' | 'gracePeriodMinutes'>,
  timezone = WORK_DAY_TIMEZONE,
): number {
  const scheduledEnd = combineDateAndTime(workDate, schedule.endTime, timezone);
  const graceMs = schedule.gracePeriodMinutes * 60_000;
  const diff = scheduledEnd.getTime() - endedAt.getTime() - graceMs;
  if (diff <= 0) return 0;
  return Math.ceil(diff / 60_000);
}

export type NoShowDeadline = {
  /** Время, к которому сотрудник должен был начать день («HH:mm»). */
  expectedStart: string;
  /** Момент невыхода: ожидаемое начало + NO_SHOW_NOTIFY_DELAY_MINUTES. */
  deadline: Date;
  /** Наступил ли момент невыхода: день рабочий по графику и время подошло. */
  isDue: boolean;
};

/**
 * Момент невыхода на работу за дату — начало дня по графику + 60 минут.
 * При согласованном «прийти попозже» сотрудник ожидается к согласованному времени,
 * поэтому порог переносится на него (более раннее время график не сокращает).
 * В выходной по графику невыхода не бывает.
 */
export function resolveNoShowDeadline(
  now: Date,
  workDate: Date,
  schedule: Pick<ResolvedDaySchedule, 'isWorkDay' | 'startTime'>,
  agreedStartTime: string | null = null,
  timezone = WORK_DAY_TIMEZONE,
): NoShowDeadline {
  const expectedStart =
    agreedStartTime && agreedStartTime > schedule.startTime ? agreedStartTime : schedule.startTime;
  const expectedStartAt = combineDateAndTime(workDate, expectedStart, timezone);
  const deadline = new Date(expectedStartAt.getTime() + NO_SHOW_NOTIFY_DELAY_MINUTES * 60_000);
  return {
    expectedStart,
    deadline,
    isDue: schedule.isWorkDay && now.getTime() >= deadline.getTime(),
  };
}

export function pickRandomGreeting(
  messages: string[],
  firstName?: string | null,
  lastName?: string | null,
): string {
  const template =
    messages.length > 0
      ? (messages[Math.floor(Math.random() * messages.length)] ?? messages[0]!)
      : 'Доброго дня, {имя}! Желаем продуктивной работы.';
  return formatGreetingWithName(template, firstName, lastName);
}

export function formatGreetingWithName(
  template: string,
  firstName?: string | null,
  lastName?: string | null,
): string {
  const name = firstName?.trim() || lastName?.trim() || 'коллега';
  if (template.includes('{имя}')) {
    return template.replace(/\{имя\}/g, name);
  }
  if (firstName?.trim()) {
    return `${firstName.trim()}, ${template}`;
  }
  return template;
}
