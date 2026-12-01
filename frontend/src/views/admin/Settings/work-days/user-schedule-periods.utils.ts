import type {
  WeeklySchedule,
  WorkDaySchedulePeriod,
  WorkDaySchedulePeriodInput,
} from '@/shared/api/crm/admin-work-days';
import {
  type InsertPeriodResult,
  type PeriodStatus,
  addDaysIso,
  periodsAffectPast as affectPast,
  describePeriodRange as describeRange,
  findOverlappingPeriod as findOverlap,
  findPeriodOn,
  formatIsoDateRu,
  getMoscowTodayIso,
  getPeriodStatus,
  insertPeriod as insertEffectivePeriod,
  isValidIsoDate,
  periodsOverlap as overlap,
  sortPeriods as sortEffectivePeriods,
  stableStringify,
  toIsoDate,
  toUtcDate,
} from '@/shared/lib/effective-periods';

/**
 * Периоды индивидуального графика сотрудника: тонкие обёртки над общими функциями
 * периодов (`shared/lib/effective-periods`) со значением «недельный график».
 */

/** Границы периода: «ГГГГ-ММ-ДД», null — без границы. */
export type SchedulePeriodRange = Pick<WorkDaySchedulePeriod, 'dateFrom' | 'dateTo'>;

export type SchedulePeriodDraft = SchedulePeriodRange & { weeklySchedule: WeeklySchedule };

export { addDaysIso, formatIsoDateRu, getMoscowTodayIso, isValidIsoDate, toIsoDate, toUtcDate };

/** «с 01.12.2026 по 20.12.2026», «с 01.12.2026 · бессрочно», «с начала учёта · бессрочно». */
export function describePeriodRange(period: SchedulePeriodRange): string {
  return describeRange(period);
}

export type SchedulePeriodStatus = PeriodStatus;

/** Статус периода относительно сегодняшней даты. */
export const getSchedulePeriodStatus = getPeriodStatus;

/** Период, действующий на дату (обе границы включительны). */
export function findSchedulePeriodOn<T extends SchedulePeriodRange>(
  periods: T[],
  iso: string
): T | null {
  return findPeriodOn(periods, iso);
}

/** Периоды в хронологическом порядке: «с начала учёта» первым, дальше по дате начала. */
export function sortSchedulePeriods<T extends SchedulePeriodRange>(periods: T[]): T[] {
  return sortEffectivePeriods(periods);
}

export const periodsOverlap = overlap;

/** Первый период, пересекающийся с кандидатом (период с excludeId не учитывается — правка себя). */
export function findOverlappingPeriod<T extends SchedulePeriodRange & { id?: string }>(
  periods: T[],
  candidate: SchedulePeriodRange,
  excludeId?: string
): T | null {
  return findOverlap(periods, candidate, excludeId);
}

export type InsertSchedulePeriodResult<T> = InsertPeriodResult<T>;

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
  return insertEffectivePeriod(existing, draft, options);
}

/** Ключ графика, не зависящий от порядка ключей в JSON (jsonb и редактор дают разный порядок). */
export function canonicalScheduleKey(schedule: WeeklySchedule | null): string {
  return stableStringify(schedule);
}

/**
 * Меняют ли новый список периодов график на прошедших датах (включая сегодня):
 * сравнивается недельный график на границах периодов.
 */
export function periodsAffectPast(
  before: SchedulePeriodDraft[],
  after: SchedulePeriodDraft[],
  todayIso: string
): boolean {
  return affectPast(before, after, todayIso, (period) => period.weeklySchedule);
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
