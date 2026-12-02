/** Периоды действия — чистые функции выбора значения «на дату». Используются рабочими
 *  графиками и расчётом з/п, поэтому живут вне модулей без зависимостей. */

/** Период: с dateFrom по dateTo включительно; null — без границы («с начала учёта» / «бессрочно»). */
export type EffectivePeriod = {
  dateFrom: Date | null;
  dateTo: Date | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Дата дня по Москве (зона учёта) — «ГГГГ-ММ-ДД». */
export function moscowDateIso(date: Date): string {
  // Локаль sv-SE даёт yyyy-mm-dd; при сбое форматирования — дата по UTC.
  const iso = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(date);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : date.toISOString().slice(0, 10);
}

/** Сегодняшний день по Москве — «ГГГГ-ММ-ДД», как getMoscowTodayIso на фронтенде. */
export function moscowTodayIso(): string {
  return moscowDateIso(new Date());
}

export function addDaysUtc(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

/** Период, действующий на дату (обе границы включительны). */
export function findPeriodOn<T extends EffectivePeriod>(
  periods: T[] | null | undefined,
  date: Date,
): T | null {
  if (!periods) return null;
  for (const period of periods) {
    if (
      (period.dateFrom === null || period.dateFrom <= date) &&
      (period.dateTo === null || period.dateTo >= date)
    ) {
      return period;
    }
  }
  return null;
}

export function periodsOverlap(a: EffectivePeriod, b: EffectivePeriod): boolean {
  const aStartsBeforeBEnd = a.dateFrom === null || b.dateTo === null || a.dateFrom <= b.dateTo;
  const bStartsBeforeAEnd = b.dateFrom === null || a.dateTo === null || b.dateFrom <= a.dateTo;
  return aStartsBeforeBEnd && bStartsBeforeAEnd;
}

/**
 * «Непрерывная» шкала (разряды мастеров): период на дату; до первого периода — первый,
 * после последнего — последний. Список — в хронологическом порядке (sortPeriods).
 */
export function continuousPeriodOn<T extends EffectivePeriod>(
  sortedPeriods: T[],
  date: Date,
): T | null {
  const first = sortedPeriods[0];
  if (!first) return null;
  const exact = findPeriodOn(sortedPeriods, date);
  if (exact) return exact;
  return first.dateFrom !== null && first.dateFrom > date
    ? first
    : sortedPeriods[sortedPeriods.length - 1]!;
}

/** Хронологический порядок: без даты начала — первыми, дальше по дате начала; бессрочный конец — позже. */
export function sortPeriods<T extends EffectivePeriod>(periods: T[]): T[] {
  return [...periods].sort((a, b) => {
    if (a.dateFrom === null && b.dateFrom === null) {
      return compareEnds(a.dateTo, b.dateTo);
    }
    if (a.dateFrom === null) return -1;
    if (b.dateFrom === null) return 1;
    return a.dateFrom.getTime() - b.dateFrom.getTime() || compareEnds(a.dateTo, b.dateTo);
  });
}

function compareEnds(a: Date | null, b: Date | null): number {
  // Бессрочный конец — самый поздний
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a.getTime() - b.getTime();
}

/** Первая пара пересекающихся периодов (в хронологическом порядке); null — пересечений нет. */
export function findPeriodsOverlap<T extends EffectivePeriod>(periods: T[]): [T, T] | null {
  const sorted = sortPeriods(periods);
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]!;
    const cur = sorted[i]!;
    if (prev.dateTo === null || cur.dateFrom === null || prev.dateTo >= cur.dateFrom) {
      return [prev, cur];
    }
  }
  return null;
}

/**
 * Непрерывная шкала (общие параметры з/п, ставки направлений): периоды идут вплотную
 * без промежутков, ровно один открытый — последний. Возвращает текст ошибки или null.
 */
export function validateContinuousChain(periods: EffectivePeriod[]): string | null {
  const sorted = sortPeriods(periods);
  if (sorted.length === 0) return 'Нужен хотя бы один период';
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]!;
    const cur = sorted[i]!;
    const prevLabel = periodLabel(prev);
    const curLabel = periodLabel(cur);
    if (prev.dateTo === null) {
      return `Бессрочный период не может быть последним перед периодом ${curLabel}`;
    }
    if (cur.dateFrom === null) {
      return `Два периода без даты начала: ${prevLabel} и ${curLabel}`;
    }
    if (addDaysUtc(prev.dateTo, 1).getTime() !== cur.dateFrom.getTime()) {
      return periodsOverlap(prev, cur)
        ? `Периоды пересекаются: ${prevLabel} и ${curLabel}`
        : `Между периодами ${prevLabel} и ${curLabel} есть разрыв`;
    }
  }
  const last = sorted[sorted.length - 1]!;
  if (last.dateTo !== null) {
    return `Последний период должен быть бессрочным (${periodLabel(last)})`;
  }
  return null;
}

/** «с 2026-12-01 по 2026-12-31», «с начала учёта по 2026-11-30», «с 2026-12-01 бессрочно». */
export function periodLabel(period: EffectivePeriod): string {
  const start = period.dateFrom
    ? `с ${period.dateFrom.toISOString().slice(0, 10)}`
    : 'с начала учёта';
  return period.dateTo
    ? `${start} по ${period.dateTo.toISOString().slice(0, 10)}`
    : `${start} бессрочно`;
}

/**
 * Дата «ГГГГ-ММ-ДД» из запроса: null для пустого значения; невалидная дата —
 * ошибка с текстом (обёртка в BadRequestException — в сервисе).
 */
export function parseIsoDateOrNull(value: string | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error('Даты периода должны быть в формате ГГГГ-ММ-ДД');
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Error(`Несуществующая дата «${value}»`);
  }
  return date;
}
