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
import {
  type DayScheduleEntry,
  WEEKDAY_KEYS,
  type WeeklySchedule,
} from '../work-schedule/weekly-schedule.types';

/**
 * Режим работы салона по данным «Рабочих дней» (admin/settings/work-days): недельный график
 * салона по графикам офиса и его менеджеров, а также их согласованные заявки. График
 * сотрудника на дату считается теми же функциями, что и в учёте рабочего дня, — сайт
 * и админка не разойдутся. Здесь только чистые вычисления; данные загружает ContactsService.
 *
 * Салон считается по менеджерам с включённым учётом времени: их график соблюдается. Кто без
 * учёта, на график салона не влияет, если есть хоть один с учётом (scheduleManagers).
 */

/** Сколько дней вперёд ищем следующее открытие, когда салон сегодня закрыт. */
export const SCHEDULE_LOOKAHEAD_DAYS = 14;
/**
 * На сколько дней вперёд показываем примечания к графику салона: праздники, особые периоды
 * и дни, когда салон отступает от недельного графика (чтобы посетитель успел спланировать визит).
 */
export const SCHEDULE_NOTES_DAYS = 10;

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
  settings: {
    defaultGracePeriodMinutes: number;
    /** Во сколько «Рабочие дни» автозакрывают незакрытый день, «ЧЧ:ММ» — конец дня для вышедшего в свой выходной */
    autoCloseTime?: string;
  };
  holidays: ScheduleHoliday[];
  leaves: ScheduleLeave[];
  requests: ScheduleRequest[];
}

/** Сотрудник — источник графика: периоды индивидуального графика; вне периодов — график его офиса. */
export interface ScheduleEmployee {
  id: string;
  user: UserScheduleSource;
  office: OfficeScheduleSource | null;
  /**
   * Включён учёт времени («Учёт времени» в «Рабочих днях»): сотрудник работает по графику из
   * своей карточки. Без учёта сотрудник этот график не соблюдает — см. scheduleManagers.
   */
  tracked: boolean;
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

/** Форма отступления от недельного графика — без дат: по ней соседние дни объединяются в диапазон. */
type DeviationShape =
  /** В рабочий по графику день салон закрыт */
  | { kind: 'closed'; closedKind: Exclude<DayOffKind, 'holiday'> | 'mixed' }
  /** Салон открыт позже или закрывается раньше, чем по графику */
  | { kind: 'hours'; startTime: string; endTime: string };

/** Отступление от недельного графика салона в ближайшие дни — диапазон дней с одним отступлением. */
export type ScheduleDeviation = DeviationShape & {
  /** «ГГГГ-ММ-ДД», включительно */
  dateFrom: string;
  dateTo: string;
};

/** Сотрудник без индивидуальных периодов — так получается чистый график офиса. */
const OFFICE_SCHEDULE_USER: UserScheduleSource = { workDaySchedulePeriods: [] };

/**
 * Выходной день недельного графика салона. Время выходного нигде не используется, но у всех
 * выходных оно одинаковое — соседние выходные собираются в одну строку («сб-вс: выходной»).
 */
const CLOSED_DAY: DayScheduleEntry = {
  enabled: false,
  startTime: '00:00',
  endTime: '00:00',
  gracePeriodMinutes: 0,
};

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

/** Рабочий день менеджера сегодня — для кружка у имени на сайте. */
export interface ManagerWorkDay {
  /** Сотрудник открыл рабочий день, и по графику он ещё не закончился */
  isOpen: boolean;
  /** Конец рабочего дня по графику (ISO); null — не определить */
  endsAt: string | null;
}

/**
 * Рабочий день менеджера сегодня: залитый кружок у имени — пока день открыт и не кончился
 * по графику. День, открытый в системе, гаснет в конце рабочего дня сотрудника по графику
 * (с согласованными изменениями), даже если сотрудник забыл его закрыть: автозакрытие
 * срабатывает позже, а сотрудника к тому времени уже нет на месте. Вышедшему в свой
 * выходной концом дня считаем время автозакрытия.
 */
export function managerWorkDay(args: {
  employee: ScheduleEmployee;
  /** Открыт ли день в системе: WorkDay за сегодня со статусом OPEN */
  isOpen: boolean;
  today: Date;
  now: Date;
  data: ScheduleData;
}): ManagerWorkDay {
  const { employee, isOpen, today, now, data } = args;
  const day = resolveEmployeeDay(employee, today, data);
  const endTime = day.isWorking && day.endTime ? day.endTime : data.settings.autoCloseTime;
  if (!endTime) return { isOpen, endsAt: null };
  const endsAt = combineDateAndTime(today, endTime);
  return { isOpen: isOpen && now < endsAt, endsAt: endsAt.toISOString() };
}

/**
 * Менеджеры, по которым считается график салона, — из всех менеджеров салона.
 *
 * График показываем по тем, кто работает с учётом времени: если среди привязанных менеджеров
 * есть хоть один с включённым учётом, салон считается только по ним. Остальные — с выключенным
 * учётом и без привязки к сотруднику — на график не влияют: их часы на сайте были бы часами,
 * когда в салоне может никого не быть. Если учёта нет ни у одного привязанного менеджера,
 * считаются все: привязанные — по своему графику, без привязки — по графику офиса.
 */
export function scheduleManagers(managers: SalonManagerSource[]): SalonManagerSource[] {
  const tracked = managers.filter((manager) => manager.employee?.tracked);
  return tracked.length > 0 ? tracked : managers;
}

/**
 * Часы салона в день и день каждого менеджера — из менеджеров, по которым салон считается
 * (scheduleManagers). Салон открыт, пока работает хоть один из них: у привязанных — по их
 * графику и заявкам, непривязанные считаются работающими по графику офиса. Если менеджеры
 * в салоне не перечислены — салон открыт по графику офиса. Открывается с самым ранним приходом,
 * закрывается с самым поздним уходом.
 */
function salonHours(args: {
  date: Date;
  office: OfficeScheduleSource | null;
  managers: SalonManagerSource[];
  data: ScheduleData;
}): {
  managerDays: SalonManagerDay[];
  /** Часы салона; null — салон в этот день закрыт */
  interval: { startTime: string; endTime: string } | null;
} {
  const { date, office, data } = args;
  const managers = scheduleManagers(args.managers);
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
  const first = working[0];
  return {
    managerDays,
    interval: first
      ? {
          startTime: working.reduce(
            (a, day) => (minutes(day.startTime) < minutes(a) ? day.startTime : a),
            first.startTime,
          ),
          endTime: working.reduce(
            (a, day) => (minutes(day.endTime) > minutes(a) ? day.endTime : a),
            first.endTime,
          ),
        }
      : null,
  };
}

/**
 * День салона — с учётом праздников, отпусков и заявок менеджеров (правило часов — в salonHours).
 * В праздник салон закрыт — чтобы он работал в праздники, ему передают данные без праздников.
 */
export function resolveSalonDay(args: {
  date: Date;
  office: OfficeScheduleSource | null;
  managers: SalonManagerSource[];
  data: ScheduleData;
}): SalonDay {
  const { date, data } = args;
  const holiday = findPeriodOn(data.holidays, date);
  const { managerDays, interval } = salonHours(args);

  return {
    date: isoDate(date),
    isOpen: interval !== null,
    opensAt: interval ? combineDateAndTime(date, interval.startTime).toISOString() : null,
    closesAt: interval ? combineDateAndTime(date, interval.endTime).toISOString() : null,
    closedKind: interval ? null : closedKindOf(holiday, managerDays),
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

/** Ключ дня недели в недельном графике: «1»–«7» (пн–вс). */
function weekdayKey(date: Date): string {
  return String(((date.getUTCDay() + 6) % 7) + 1);
}

/** Почему салон закрыт: праздник, а иначе — по дням менеджеров. */
function closedKindOf(
  holiday: ScheduleHoliday | null,
  managerDays: SalonManagerDay[],
): SalonDay['closedKind'] {
  if (holiday) return 'holiday';
  if (managerDays.length === 0) return 'day_off';
  const kinds = new Set(managerDays.map((day) => day.offKind ?? 'day_off'));
  return kinds.size === 1 ? (kinds.values().next().value as DayOffKind) : 'mixed';
}

/** Одно и то же отступление в соседние дни — показывается одним диапазоном. */
function sameDeviation(a: DeviationShape, b: DeviationShape): boolean {
  if (a.kind === 'closed') {
    return b.kind === 'closed' && a.closedKind === b.closedKind;
  }
  return b.kind === 'hours' && a.startTime === b.startTime && a.endTime === b.endTime;
}

/**
 * Отступления салона от недельного графика на завтра и ближайшие SCHEDULE_NOTES_DAYS дней:
 * дни, когда салон закрыт (у всех менеджеров выходной, отпуск или больничный), и дни, когда
 * он открыт с другими часами. Идущие подряд дни с одним отступлением — одним диапазоном;
 * обычные по графику выходные внутри диапазона его не разрывают. Не попадают сегодняшний день
 * (его часы видны в статусе) и дни, которые показываются отдельно, — праздник и день особого
 * периода. Данные — без праздников: праздник закрывает салон целиком и считается в dayFor.
 */
export function collectScheduleDeviations(args: {
  from: Date;
  office: OfficeScheduleSource;
  managers: SalonManagerSource[];
  data: ScheduleData;
  /** Праздник или день особого периода — такой день показывается отдельным примечанием */
  isShownSeparately: (date: Date) => boolean;
}): ScheduleDeviation[] {
  const { from, office, managers, data, isShownSeparately } = args;
  const result: ScheduleDeviation[] = [];
  let current: ScheduleDeviation | null = null;
  const finish = () => {
    if (current) result.push(current);
    current = null;
  };

  for (let offset = 1; offset <= SCHEDULE_NOTES_DAYS; offset += 1) {
    const date = addDaysUtc(from, offset);
    if (isShownSeparately(date)) {
      finish();
      continue;
    }
    // По недельному графику салон в этот день закрыт и так — отступления нет; открытый
    // диапазон не разрываем: за выходным то же отступление может продолжиться
    const regular = salonWeeklySchedule({ office, managers, data, date })[weekdayKey(date)]!;
    if (!regular.enabled) continue;

    const { managerDays, interval } = salonHours({ date, office, managers, data });
    const deviation: DeviationShape | null = !interval
      ? {
          kind: 'closed',
          // Праздничные дни исключены выше (isShownSeparately) — повод закрытия не «праздник»
          closedKind: closedKindOf(findPeriodOn(data.holidays, date), managerDays) as
            | Exclude<DayOffKind, 'holiday'>
            | 'mixed',
        }
      : interval.startTime === regular.startTime && interval.endTime === regular.endTime
        ? null
        : { kind: 'hours', startTime: interval.startTime, endTime: interval.endTime };

    // Обычный рабочий день закрывает диапазон
    if (!deviation) {
      finish();
    } else if (current && sameDeviation(current, deviation)) {
      current.dateTo = isoDate(date);
    } else {
      finish();
      current = { ...deviation, dateFrom: isoDate(date), dateTo: isoDate(date) };
    }
  }
  finish();
  return result;
}

/** Праздники, действующие в ближайшие `days` дней от `from` (включая начавшиеся раньше). */
export function upcomingHolidays<T extends ScheduleHoliday>(
  holidays: T[],
  from: Date,
  days = SCHEDULE_NOTES_DAYS,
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

/** Недельный график сотрудника на дату — тот же, по которому считается его день. */
function employeeWeeklySchedule(
  employee: ScheduleEmployee,
  date: Date,
  data: ScheduleData,
): WeeklySchedule {
  return resolveWeeklySchedule(employee.user, employee.office, data.settings, date);
}

/**
 * Недельный график салона без заявок, отпусков и праздников — по тому же правилу, что и часы
 * салона в день (salonHours): для каждого дня недели объединяются часы всех, кто в этот день
 * работает из менеджеров, по которым салон считается (scheduleManagers), — привязанные по своему
 * графику или графику офиса, непривязанные по графику офиса салона; без менеджеров — график
 * офиса. Салон работает с самого раннего прихода до самого позднего ухода. Это график, по
 * которому салон реально работает, — его и показываем на сайте вместо графика офиса.
 */
export function salonWeeklySchedule(args: {
  office: OfficeScheduleSource;
  managers: SalonManagerSource[];
  data: ScheduleData;
  date: Date;
}): WeeklySchedule {
  const { office, data, date } = args;
  const managers = scheduleManagers(args.managers);
  const officeWeekly = officeWeeklySchedule(office, date, data);
  const sources = managers.map((manager) =>
    manager.employee ? employeeWeeklySchedule(manager.employee, date, data) : officeWeekly,
  );
  // Менеджеры в салоне не перечислены — салон работает по графику офиса
  if (managers.length === 0) sources.push(officeWeekly);

  const minutes = (time: string) => parseTimeToMinutes(time);
  const schedule: WeeklySchedule = {};
  for (const key of WEEKDAY_KEYS) {
    const working = sources.map((source) => source[key]!).filter((day) => day.enabled);
    const first = working[0];
    schedule[key] = first
      ? {
          enabled: true,
          startTime: working.reduce(
            (a, day) => (minutes(day.startTime) < minutes(a) ? day.startTime : a),
            first.startTime,
          ),
          endTime: working.reduce(
            (a, day) => (minutes(day.endTime) > minutes(a) ? day.endTime : a),
            first.endTime,
          ),
          gracePeriodMinutes: first.gracePeriodMinutes,
        }
      : CLOSED_DAY;
  }
  return schedule;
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
 * («пн-пт: 9-18», «сб-вс: выходной»); одинаковые дни собираются вместе, даже если не идут
 * подряд. adjacentOnly — только дни подряд: график остаётся в порядке дней недели
 * («пн: выходной», «вт-пт: 10-15», «сб: 10-15», «вс: выходной») — так показываем график салона.
 */
export function weeklyScheduleLines(
  weekly: WeeklySchedule,
  { adjacentOnly = false }: { adjacentOnly?: boolean } = {},
): string[] {
  const groups: Array<{ signature: string; days: number[]; day: WeeklySchedule[string] }> = [];
  for (const key of WEEKDAY_KEYS) {
    const day = weekly[key]!;
    const signature = `${day.enabled}|${day.startTime}|${day.endTime}`;
    // Дни идут по порядку: соседний с тем же режимом день — только в последней группе
    const last = groups[groups.length - 1];
    const group = adjacentOnly
      ? last && last.signature === signature && last.days[last.days.length - 1] === Number(key) - 1
        ? last
        : null
      : (groups.find((item) => item.signature === signature) ?? null);
    if (group) {
      group.days.push(Number(key));
    } else {
      groups.push({ signature, days: [Number(key)], day });
    }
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
