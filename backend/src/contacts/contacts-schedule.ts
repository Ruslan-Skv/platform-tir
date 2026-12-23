import { WorkDayLeaveType, WorkDayRequestStatus, WorkDayRequestType } from '@prisma/client';
import { addDaysUtc, findPeriodOn } from '../common/utils/effective-periods.helper';
import {
  combineDateAndTime,
  findSchedulePeriodForDate,
  isWorkDayPeriodRequestType,
  parseTimeToMinutes,
  resolveDaySchedule,
  resolveWeeklySchedule,
  type OfficeScheduleSource,
  type ResolvedDaySchedule,
  type UserScheduleSource,
} from '../work-schedule/work-day.utils';
import { WEEKDAY_KEYS, type WeeklySchedule } from '../work-schedule/weekly-schedule.types';

/**
 * Режим работы салона по данным «Рабочих дней» (admin/settings/work-days): недельный график
 * офиса, индивидуальные графики сотрудников и их согласованные заявки. График сотрудника
 * на дату считается теми же функциями, что и в учёте рабочего дня, — сайт и админка
 * не разойдутся. Здесь только чистые вычисления; данные загружает ContactsService.
 */

/** На сколько дней вперёд показываем отклонения менеджеров от графика (сегодня и ещё 6 дней). */
export const SCHEDULE_CHANGES_DAYS = 7;
/** Сколько дней вперёд ищем следующее открытие, когда салон сегодня закрыт. */
export const SCHEDULE_LOOKAHEAD_DAYS = 14;
/** На сколько дней вперёд показываем праздники (чтобы посетитель успел спланировать визит). */
export const HOLIDAYS_AHEAD_DAYS = 35;

const WEEKDAY_SHORT = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];

/** Праздник — нерабочий день для всех (WorkDayHoliday). */
export interface ScheduleHoliday {
  title: string | null;
  dateFrom: Date;
  dateTo: Date;
}

/** Отпуск или больничный, отмеченный суперадмином (WorkDayLeave). */
export interface ScheduleLeave {
  userId: string;
  type: WorkDayLeaveType;
  dateFrom: Date;
  dateTo: Date;
}

/** Заявка сотрудника (WorkDayRequest); учитываются только согласованные. */
export interface ScheduleRequest {
  userId: string;
  type: WorkDayRequestType;
  status: WorkDayRequestStatus;
  requestDate: Date;
  requestDateTo: Date | null;
  /** HH:mm — время прихода (LATE_ARRIVAL) или ухода (EARLY_LEAVE) */
  proposedEndTime: string | null;
}

export interface ScheduleData {
  settings: { defaultGracePeriodMinutes: number };
  holidays: ScheduleHoliday[];
  leaves: ScheduleLeave[];
  requests: ScheduleRequest[];
}

/** Сотрудник — источник графика: периоды индивидуального графика; вне периодов — график его офиса. */
export interface ScheduleEmployee {
  id: string;
  user: UserScheduleSource;
  office: OfficeScheduleSource | null;
}

/** Почему сотрудник не работает: выходной по графику, согласованный выходной, праздник, больничный, отпуск. */
export type DayOffKind = 'day_off' | 'approved_day_off' | 'holiday' | 'sick' | 'vacation';

/** День сотрудника: работает ли, с какого и по какое время — с учётом согласованных заявок. */
export interface EmployeeDay {
  isWorking: boolean;
  offKind: DayOffKind | null;
  /** «ЧЧ:ММ»; null — сотрудник в этот день не работает */
  startTime: string | null;
  endTime: string | null;
  /** Согласован поздний выход — startTime позже графика */
  late: boolean;
  /** Согласован ранний уход — endTime раньше графика */
  earlyLeave: boolean;
  /** В этот день действует индивидуальный график сотрудника, а не офисный */
  ownSchedule: boolean;
}

/** Менеджер салона: с привязанным аккаунтом сотрудника (тогда его график известен) или без него. */
export interface SalonManagerSource {
  id: string;
  employee: ScheduleEmployee | null;
}

export interface SalonManagerDay extends Omit<EmployeeDay, 'ownSchedule'> {
  managerId: string;
  /** null — менеджер без привязки: считается, что он работает по графику офиса */
  employeeId: string | null;
}

export interface SalonDay {
  /** «ГГГГ-ММ-ДД» */
  date: string;
  /** Работает ли салон в этот день хоть какое-то время */
  isOpen: boolean;
  /** ISO-время открытия и закрытия (в часовом поясе компании) */
  opensAt: string | null;
  closesAt: string | null;
  closedKind: DayOffKind | 'mixed' | null;
  holidayTitle: string | null;
  managers: SalonManagerDay[];
}

export type ScheduleChangeKind = 'late' | 'early_leave' | DayOffKind | 'closed';

/** Отклонение от графика в ближайшие дни — по менеджеру или по всему салону. */
export interface ScheduleChange {
  /** «ГГГГ-ММ-ДД» */
  date: string;
  /** null — относится ко всему салону (салон закрыт) */
  managerId: string | null;
  kind: ScheduleChangeKind;
  /** late — время прихода */
  startTime: string | null;
  /** early_leave — время ухода */
  endTime: string | null;
}

/** Сотрудник без индивидуальных периодов — так получается чистый график офиса. */
const OFFICE_SCHEDULE_USER: UserScheduleSource = { workDaySchedulePeriods: [] };

export function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function isBetween(date: Date, from: Date, to: Date): boolean {
  return from <= date && date <= to;
}

function isSameDay(a: Date, b: Date): boolean {
  return a.getTime() === b.getTime();
}

function dayOff(offKind: DayOffKind, ownSchedule = false): EmployeeDay {
  return {
    isWorking: false,
    offKind,
    startTime: null,
    endTime: null,
    late: false,
    earlyLeave: false,
    ownSchedule,
  };
}

/**
 * День сотрудника. Праздник, отпуск, больничный и согласованный выходной перекрывают график;
 * согласованные поздний выход и ранний уход сдвигают границы дня.
 */
export function resolveEmployeeDay(
  employee: ScheduleEmployee,
  date: Date,
  data: ScheduleData,
): EmployeeDay {
  if (findPeriodOn(data.holidays, date)) {
    return dayOff('holiday');
  }
  const { user, office } = employee;
  const ownSchedule = findSchedulePeriodForDate(user.workDaySchedulePeriods, date) !== null;
  const approved = data.requests.filter(
    (request) => request.userId === employee.id && request.status === WorkDayRequestStatus.APPROVED,
  );

  const leave = data.leaves.find(
    (item) => item.userId === employee.id && isBetween(date, item.dateFrom, item.dateTo),
  );
  if (leave) {
    return dayOff(leave.type === WorkDayLeaveType.VACATION ? 'vacation' : 'sick', ownSchedule);
  }
  const leaveRequest = approved.find(
    (request) =>
      isWorkDayPeriodRequestType(request.type) &&
      isBetween(date, request.requestDate, request.requestDateTo ?? request.requestDate),
  );
  if (leaveRequest) {
    return dayOff(
      leaveRequest.type === WorkDayRequestType.VACATION_LEAVE ? 'vacation' : 'sick',
      ownSchedule,
    );
  }
  if (
    approved.some(
      (request) =>
        request.type === WorkDayRequestType.DAY_OFF && isSameDay(request.requestDate, date),
    )
  ) {
    return dayOff('approved_day_off', ownSchedule);
  }

  const base: ResolvedDaySchedule = resolveDaySchedule(user, office, data.settings, date);
  if (!base.isWorkDay) {
    return dayOff('day_off', ownSchedule);
  }

  let startTime = base.startTime;
  let endTime = base.endTime;
  let late = false;
  let earlyLeave = false;
  const onThisDay = (request: ScheduleRequest) => isSameDay(request.requestDate, date);
  const lateArrival = approved.find(
    (request) => request.type === WorkDayRequestType.LATE_ARRIVAL && onThisDay(request),
  );
  if (
    lateArrival?.proposedEndTime &&
    parseTimeToMinutes(lateArrival.proposedEndTime) > parseTimeToMinutes(startTime)
  ) {
    startTime = lateArrival.proposedEndTime;
    late = true;
  }
  const earlyLeaveRequest = approved.find(
    (request) => request.type === WorkDayRequestType.EARLY_LEAVE && onThisDay(request),
  );
  if (
    earlyLeaveRequest?.proposedEndTime &&
    parseTimeToMinutes(earlyLeaveRequest.proposedEndTime) < parseTimeToMinutes(endTime)
  ) {
    endTime = earlyLeaveRequest.proposedEndTime;
    earlyLeave = true;
  }
  // Поздний выход оказался позже раннего ухода — работать в этот день уже нечем
  if (parseTimeToMinutes(startTime) >= parseTimeToMinutes(endTime)) {
    return dayOff('approved_day_off', ownSchedule);
  }
  return {
    isWorking: true,
    offKind: null,
    startTime,
    endTime,
    late,
    earlyLeave,
    ownSchedule,
  };
}

/** График офиса на дату: null — офис не задан, праздник или выходной день. */
export function resolveOfficeDay(
  office: OfficeScheduleSource | null,
  date: Date,
  data: ScheduleData,
): ResolvedDaySchedule | null {
  if (!office || findPeriodOn(data.holidays, date)) {
    return null;
  }
  const day = resolveDaySchedule(OFFICE_SCHEDULE_USER, office, data.settings, date);
  return day.isWorkDay ? day : null;
}

/** Закрытый день салона — праздник или иной нерабочий день целиком. */
export function closedSalonDay(
  date: Date,
  closedKind: SalonDay['closedKind'],
  holidayTitle: string | null = null,
): SalonDay {
  return {
    date: isoDate(date),
    isOpen: false,
    opensAt: null,
    closesAt: null,
    closedKind,
    holidayTitle,
    managers: [],
  };
}

/**
 * День салона. Салон открыт, пока работает хоть один из его менеджеров: у привязанных —
 * по их графику и заявкам, непривязанные считаются работающими по графику офиса. Если
 * менеджеры в салоне не перечислены — салон открыт по графику офиса. В праздник салон
 * закрыт — чтобы он работал в праздники, ему передают данные без праздников.
 */
export function resolveSalonDay(args: {
  date: Date;
  office: OfficeScheduleSource | null;
  managers: SalonManagerSource[];
  data: ScheduleData;
}): SalonDay {
  const { date, office, managers, data } = args;
  const holiday = findPeriodOn(data.holidays, date);
  const officeDay = resolveOfficeDay(office, date, data);

  const managerDays: SalonManagerDay[] = managers.map((manager) => {
    const day = manager.employee ? resolveEmployeeDay(manager.employee, date, data) : null;
    return {
      managerId: manager.id,
      employeeId: manager.employee?.id ?? null,
      isWorking: day?.isWorking ?? false,
      offKind: day?.offKind ?? null,
      startTime: day?.startTime ?? null,
      endTime: day?.endTime ?? null,
      late: day?.late ?? false,
      earlyLeave: day?.earlyLeave ?? false,
    };
  });

  const working: Array<{ startTime: string; endTime: string }> = [];
  managerDays.forEach((day) => {
    // Менеджер без привязки к сотруднику считается работающим по графику офиса
    if (day.employeeId === null) {
      if (officeDay) working.push(officeDay);
    } else if (day.isWorking && day.startTime && day.endTime) {
      working.push({ startTime: day.startTime, endTime: day.endTime });
    }
  });
  // Менеджеры в салоне не перечислены — салон открыт по графику офиса
  if (managers.length === 0 && officeDay) {
    working.push(officeDay);
  }

  const minutes = (time: string) => parseTimeToMinutes(time);
  const isOpen = working.length > 0;
  const first = working[0]!;
  const earliest = working.reduce(
    (a, b) => (minutes(b.startTime) < minutes(a.startTime) ? b : a),
    first,
  );
  const latest = working.reduce((a, b) => (minutes(b.endTime) > minutes(a.endTime) ? b : a), first);
  const opensAt = isOpen ? combineDateAndTime(date, earliest.startTime) : null;
  const closesAt = isOpen ? combineDateAndTime(date, latest.endTime) : null;

  let closedKind: SalonDay['closedKind'] = null;
  if (!isOpen) {
    if (holiday) {
      closedKind = 'holiday';
    } else if (managerDays.length === 0) {
      closedKind = 'day_off';
    } else {
      const kinds = new Set(managerDays.map((day) => day.offKind ?? 'day_off'));
      closedKind = kinds.size === 1 ? (kinds.values().next().value as DayOffKind) : 'mixed';
    }
  }

  return {
    date: isoDate(date),
    isOpen,
    opensAt: opensAt?.toISOString() ?? null,
    closesAt: closesAt?.toISOString() ?? null,
    closedKind,
    holidayTitle: holiday?.title ?? null,
    managers: managerDays,
  };
}

/** Ближайшее открытие после дня `after` — первый открытый день из следующих двух недель. */
export function findNextOpenAt(
  dayFor: (date: Date) => SalonDay | null,
  after: Date,
): string | null {
  for (let offset = 1; offset <= SCHEDULE_LOOKAHEAD_DAYS; offset += 1) {
    const day = dayFor(addDaysUtc(after, offset));
    if (day?.isOpen) {
      return day.opensAt;
    }
  }
  return null;
}

/**
 * Отклонения менеджеров от графика на сегодня и ближайшие дни: согласованные выходные,
 * поздние выходы и ранние уходы, больничные и отпуска, дни, когда салон закрыт.
 * Выходной менеджера по его индивидуальному графику попадает в список, только если офис
 * в этот день работает; в праздники график не показываем — праздник закрывает салон целиком.
 */
export function collectScheduleChanges(args: {
  from: Date;
  office: OfficeScheduleSource | null;
  managers: SalonManagerSource[];
  data: ScheduleData;
}): ScheduleChange[] {
  const changes: ScheduleChange[] = [];
  for (let offset = 0; offset < SCHEDULE_CHANGES_DAYS; offset += 1) {
    const date = addDaysUtc(args.from, offset);
    if (findPeriodOn(args.data.holidays, date)) {
      continue;
    }
    const officeDay = resolveOfficeDay(args.office, date, args.data);

    for (const manager of args.managers) {
      if (!manager.employee) continue;
      const day = resolveEmployeeDay(manager.employee, date, args.data);
      if (day.isWorking) {
        if (day.late) {
          changes.push({
            date: isoDate(date),
            managerId: manager.id,
            kind: 'late',
            startTime: day.startTime,
            endTime: null,
          });
        }
        if (day.earlyLeave) {
          changes.push({
            date: isoDate(date),
            managerId: manager.id,
            kind: 'early_leave',
            startTime: null,
            endTime: day.endTime,
          });
        }
      } else if (day.offKind !== 'day_off' || officeDay) {
        changes.push({
          date: isoDate(date),
          managerId: manager.id,
          kind: day.offKind as DayOffKind,
          startTime: null,
          endTime: null,
        });
      }
    }

    const hasBoundManagers = args.managers.some((manager) => manager.employee);
    if (officeDay && hasBoundManagers && !resolveSalonDay({ ...args, date }).isOpen) {
      changes.push({
        date: isoDate(date),
        managerId: null,
        kind: 'closed',
        startTime: null,
        endTime: null,
      });
    }
  }
  return changes;
}

/** Праздники, действующие в ближайшие `days` дней от `from` (включая начавшиеся раньше). */
export function upcomingHolidays<T extends ScheduleHoliday>(
  holidays: T[],
  from: Date,
  days = HOLIDAYS_AHEAD_DAYS,
): T[] {
  const until = addDaysUtc(from, days);
  return holidays
    .filter((holiday) => holiday.dateFrom <= until && holiday.dateTo >= from)
    .sort((a, b) => a.dateFrom.getTime() - b.dateFrom.getTime());
}

/** Недельный график офиса. */
export function officeWeeklySchedule(
  office: OfficeScheduleSource,
  date: Date,
  data: ScheduleData,
): WeeklySchedule {
  return resolveWeeklySchedule(OFFICE_SCHEDULE_USER, office, data.settings, date);
}

/** Индивидуальный график сотрудника, действующий на дату; null — в этот день действует график офиса. */
export function employeeOwnSchedule(
  employee: ScheduleEmployee,
  date: Date,
  data: ScheduleData,
): WeeklySchedule | null {
  if (findSchedulePeriodForDate(employee.user.workDaySchedulePeriods, date) === null) {
    return null;
  }
  return resolveWeeklySchedule(employee.user, employee.office, data.settings, date);
}

/** «9-18»: часы без нуля впереди, минуты — только если они не нулевые. */
function shortTime(time: string): string {
  const withoutZero = String(parseInt(time, 10));
  return time.endsWith(':00') ? withoutZero : `${withoutZero}:${time.slice(3)}`;
}

export function formatTimeRange(startTime: string, endTime: string): string {
  return `${shortTime(startTime)}-${shortTime(endTime)}`;
}

/** Дни недели одной строкой: идущие подряд схлопываются в диапазон («пн-пт»). */
function formatDayList(days: number[]): string {
  const parts: string[] = [];
  let index = 0;
  while (index < days.length) {
    let last = index;
    while (last + 1 < days.length && days[last + 1] === days[last] + 1) {
      last += 1;
    }
    parts.push(
      index === last
        ? WEEKDAY_SHORT[days[index]! - 1]!
        : `${WEEKDAY_SHORT[days[index]! - 1]!}-${WEEKDAY_SHORT[days[last]! - 1]!}`,
    );
    index = last + 1;
  }
  return parts.join(', ');
}

/**
 * Строки недельного графика в стиле подвала сайта: дни с одинаковым режимом — одной строкой
 * («пн-пт: 9-18», «сб-вс: выходной»).
 */
export function weeklyScheduleLines(weekly: WeeklySchedule): string[] {
  const groups: Array<{ signature: string; days: number[]; day: WeeklySchedule[string] }> = [];
  for (const key of WEEKDAY_KEYS) {
    const day = weekly[key]!;
    const signature = `${day.enabled}|${day.startTime}|${day.endTime}`;
    let group = groups.find((item) => item.signature === signature);
    if (!group) {
      group = { signature, days: [], day };
      groups.push(group);
    }
    group.days.push(Number(key));
  }
  return groups.map((group) =>
    group.day.enabled
      ? `${formatDayList(group.days)}: ${formatTimeRange(group.day.startTime, group.day.endTime)}`
      : `${formatDayList(group.days)}: выходной`,
  );
}

/** Интервал из строки режима («пн-пт: 11-19», «сб: 12:30-16»); null — выходной или не разобрать. */
export function parseWorkingHoursInterval(
  line: string | null | undefined,
): { startTime: string; endTime: string } | null {
  if (!line) {
    return null;
  }
  const match = line.match(/(\d{1,2})(?::(\d{2}))?\s*[-–—]\s*(\d{1,2})(?::(\d{2}))?/);
  if (!match) {
    return null;
  }
  const pad = (value: string) => value.padStart(2, '0');
  const startTime = `${pad(match[1]!)}:${pad(match[2] ?? '00')}`;
  const endTime = `${pad(match[3]!)}:${pad(match[4] ?? '00')}`;
  const valid = (time: string) => {
    const [hours, minutes] = time.split(':').map(Number);
    return hours! < 24 && minutes! < 60;
  };
  if (
    !valid(startTime) ||
    !valid(endTime) ||
    parseTimeToMinutes(startTime) >= parseTimeToMinutes(endTime)
  ) {
    return null;
  }
  return { startTime, endTime };
}

export interface WorkingHoursLines {
  weekdays: string | null;
  saturday: string | null;
  sunday: string | null;
}

export function hasWorkingHoursLines(lines: WorkingHoursLines): boolean {
  return Boolean(lines.weekdays || lines.saturday || lines.sunday);
}

function lineForDate(lines: WorkingHoursLines, date: Date): string | null {
  const weekday = ((date.getUTCDay() + 6) % 7) + 1;
  if (weekday <= 5) return lines.weekdays;
  return weekday === 6 ? lines.saturday : lines.sunday;
}

/**
 * День салона по строкам режима, заданным вручную: будни — строка weekdays, суббота и
 * воскресенье — свои. Пустая строка или «выходной» — закрыто; иной текст без интервала
 * («по записи») — null: по такой строке не определить, открыт ли салон.
 */
export function resolveLinesDay(lines: WorkingHoursLines, date: Date): SalonDay | null {
  const line = lineForDate(lines, date)?.trim() ?? '';
  const interval = parseWorkingHoursInterval(line);
  if (!interval && line && !/выходной/i.test(line)) {
    return null;
  }
  return interval
    ? {
        date: isoDate(date),
        isOpen: true,
        opensAt: combineDateAndTime(date, interval.startTime).toISOString(),
        closesAt: combineDateAndTime(date, interval.endTime).toISOString(),
        closedKind: null,
        holidayTitle: null,
        managers: [],
      }
    : closedSalonDay(date, 'day_off');
}
