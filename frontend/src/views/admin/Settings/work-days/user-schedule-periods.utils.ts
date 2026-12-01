import type {
  WeeklySchedule,
  WorkDaySchedulePeriod,
  WorkDaySchedulePeriodInput,
} from '@/shared/api/crm/admin-work-days';

import { WEEKDAY_ROWS } from './weekly-schedule.utils';

/** Границы периода: «ГГГГ-ММ-ДД», null — без границы. */
export type SchedulePeriodRange = Pick<WorkDaySchedulePeriod, 'dateFrom' | 'dateTo'>;

export type SchedulePeriodDraft = SchedulePeriodRange & { weeklySchedule: WeeklySchedule };

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function toUtcDate(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

export function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Сдвиг даты «ГГГГ-ММ-ДД» на несколько дней (в UTC — без зависимости от летнего времени). */
export function addDaysIso(iso: string, days: number): string {
  const date = toUtcDate(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return toIsoDate(date);
}

/** Сегодняшняя дата в часовом поясе учёта (Москва) — «ГГГГ-ММ-ДД», как её считает сервер. */
export function getMoscowTodayIso(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) return false;
  const date = toUtcDate(value);
  return !Number.isNaN(date.getTime()) && toIsoDate(date) === value;
}

/** «ГГГГ-ММ-ДД» → «ДД.ММ.ГГГГ». */
export function formatIsoDateRu(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${day}.${month}.${year}`;
}

/** «с 01.12.2026 по 20.12.2026», «с 01.12.2026 · бессрочно», «с начала учёта · бессрочно». */
export function describePeriodRange(period: SchedulePeriodRange): string {
  const start = period.dateFrom ? `с ${formatIsoDateRu(period.dateFrom)}` : 'с начала учёта';
  return period.dateTo ? `${start} по ${formatIsoDateRu(period.dateTo)}` : `${start} · бессрочно`;
}

export type SchedulePeriodStatus = 'current' | 'past' | 'future';

/** Статус периода относительно сегодняшней даты. */
export function getSchedulePeriodStatus(
  period: SchedulePeriodRange,
  todayIso: string
): SchedulePeriodStatus {
  if (period.dateFrom && period.dateFrom > todayIso) return 'future';
  if (period.dateTo && period.dateTo < todayIso) return 'past';
  return 'current';
}

/** Период, действующий на дату (обе границы включительны). */
export function findSchedulePeriodOn<T extends SchedulePeriodRange>(
  periods: T[],
  iso: string
): T | null {
  return (
    periods.find(
      (period) =>
        (period.dateFrom === null || period.dateFrom <= iso) &&
        (period.dateTo === null || period.dateTo >= iso)
    ) ?? null
  );
}

function compareNullableEnd(a: string | null, b: string | null): number {
  // Бессрочный конец — самый поздний
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a.localeCompare(b);
}

/** Периоды в хронологическом порядке: «с начала учёта» первым, дальше по дате начала. */
export function sortSchedulePeriods<T extends SchedulePeriodRange>(periods: T[]): T[] {
  return [...periods].sort((a, b) => {
    if (a.dateFrom === null && b.dateFrom === null) {
      return compareNullableEnd(a.dateTo, b.dateTo);
    }
    if (a.dateFrom === null) return -1;
    if (b.dateFrom === null) return 1;
    return a.dateFrom.localeCompare(b.dateFrom) || compareNullableEnd(a.dateTo, b.dateTo);
  });
}

export function periodsOverlap(a: SchedulePeriodRange, b: SchedulePeriodRange): boolean {
  const aStartsBeforeBEnd = a.dateFrom === null || b.dateTo === null || a.dateFrom <= b.dateTo;
  const bStartsBeforeAEnd = b.dateFrom === null || a.dateTo === null || b.dateFrom <= a.dateTo;
  return aStartsBeforeBEnd && bStartsBeforeAEnd;
}

/** Первый период, пересекающийся с кандидатом (период с excludeId не учитывается — правка себя). */
export function findOverlappingPeriod<T extends SchedulePeriodRange & { id?: string }>(
  periods: T[],
  candidate: SchedulePeriodRange,
  excludeId?: string
): T | null {
  return (
    periods.find(
      (period) =>
        (excludeId === undefined || period.id !== excludeId) && periodsOverlap(period, candidate)
    ) ?? null
  );
}

export type InsertSchedulePeriodResult<T> = {
  periods: T[];
  /** Период, который обрезается накануне даты начала нового (null — такого нет). */
  cutPeriod: T | null;
  /** Период, пересекающийся с новым и не являющийся предыдущим: применить нельзя. */
  conflict: T | null;
};

/**
 * «Добавить график с даты»: предыдущий период, действовавший на дату начала,
 * обрезается накануне. При returnPrevious и ограниченном новом периоде прежний
 * график возвращается на следующий день после его окончания.
 */
export function insertSchedulePeriod<T extends SchedulePeriodDraft & { id?: string }>(
  existing: T[],
  draft: T,
  options: { returnPrevious?: boolean } = {}
): InsertSchedulePeriodResult<T> {
  if (draft.dateFrom === null) {
    // «С начала учёта» перекрывает любой уже существующий период.
    const [first] = sortSchedulePeriods(existing);
    return { periods: existing, cutPeriod: null, conflict: first ?? null };
  }
  const start = draft.dateFrom;

  let cutPeriod: T | null = null;
  let conflict: T | null = null;
  for (const period of existing) {
    const isPrevious =
      (period.dateFrom === null || period.dateFrom < start) &&
      (period.dateTo === null || period.dateTo >= start);
    if (isPrevious) {
      cutPeriod = period;
      continue;
    }
    if (periodsOverlap(period, draft)) {
      conflict = period;
      break;
    }
  }
  if (conflict) {
    return { periods: existing, cutPeriod, conflict };
  }

  const next = existing.map((period) =>
    period === cutPeriod ? { ...period, dateTo: addDaysIso(start, -1) } : period
  );
  if (options.returnPrevious && cutPeriod && draft.dateTo !== null) {
    const originalEnd = cutPeriod.dateTo;
    const resumeFrom = addDaysIso(draft.dateTo, 1);
    if (originalEnd === null || originalEnd >= resumeFrom) {
      next.push({ ...cutPeriod, id: undefined, dateFrom: resumeFrom, dateTo: originalEnd });
    }
  }
  next.push(draft);
  return { periods: sortSchedulePeriods(next), cutPeriod, conflict: null };
}

/** Ключ графика, не зависящий от порядка ключей в JSON (jsonb и редактор дают разный порядок). */
export function canonicalScheduleKey(schedule: WeeklySchedule | null): string {
  return WEEKDAY_ROWS.map(({ key }) => {
    const day = schedule?.[key];
    return day
      ? `${key}:${day.enabled ? 1 : 0}:${day.startTime}:${day.endTime}:${day.gracePeriodMinutes}`
      : `${key}:-`;
  }).join('|');
}

/**
 * Меняют ли новый список периодов график на прошедших датах (включая сегодня).
 * График кусочно-постоянный, поэтому сравниваем его на границах периодов, а не на каждом дне.
 */
export function periodsAffectPast(
  before: SchedulePeriodDraft[],
  after: SchedulePeriodDraft[],
  todayIso: string
): boolean {
  const dates = new Set<string>([todayIso]);
  let hasOpenStart = false;
  for (const period of [...before, ...after]) {
    if (period.dateFrom === null) hasOpenStart = true;
    else dates.add(period.dateFrom);
    if (period.dateTo !== null) dates.add(addDaysIso(period.dateTo, 1));
  }
  const probes = [...dates].filter((iso) => iso <= todayIso);
  if (hasOpenStart && probes.length > 0) {
    // Самый ранний сегмент «с начала учёта» — проба накануне его первой границы.
    const earliest = probes.reduce((min, iso) => (iso < min ? iso : min));
    probes.push(addDaysIso(earliest, -1));
  }
  return probes.some((probe) => {
    const beforeKey = canonicalScheduleKey(
      findSchedulePeriodOn(before, probe)?.weeklySchedule ?? null
    );
    const afterKey = canonicalScheduleKey(
      findSchedulePeriodOn(after, probe)?.weeklySchedule ?? null
    );
    return beforeKey !== afterKey;
  });
}

/** Период для запроса сохранения: только поля, которые принимает API. */
export function toSchedulePeriodInput(
  period: SchedulePeriodDraft & { id?: string }
): WorkDaySchedulePeriodInput {
  return {
    ...(period.id ? { id: period.id } : {}),
    dateFrom: period.dateFrom,
    dateTo: period.dateTo,
    weeklySchedule: period.weeklySchedule,
  };
}
