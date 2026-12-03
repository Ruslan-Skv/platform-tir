/**
 * Периоды действия — общие чистые функции «значение на дату». Используются рабочими
 * графиками и настройками расчёта з/п, поэтому живут в shared и ни от чего не зависят.
 *
 * Границы периода — «ГГГГ-ММ-ДД», обе включительны; null — без границы
 * («с начала учёта» у начала, «бессрочно» у конца).
 */

export type EffectivePeriod = {
  dateFrom: string | null;
  dateTo: string | null;
};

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
export function describePeriodRange(period: EffectivePeriod): string {
  const start = period.dateFrom ? `с ${formatIsoDateRu(period.dateFrom)}` : 'с начала учёта';
  return period.dateTo ? `${start} по ${formatIsoDateRu(period.dateTo)}` : `${start} · бессрочно`;
}

export type PeriodStatus = 'current' | 'past' | 'future';

/** Статус периода относительно сегодняшней даты (границы включительны). */
export function getPeriodStatus(period: EffectivePeriod, todayIso: string): PeriodStatus {
  if (period.dateFrom && period.dateFrom > todayIso) return 'future';
  if (period.dateTo && period.dateTo < todayIso) return 'past';
  return 'current';
}

/** Период, действующий на дату (обе границы включительны). */
export function findPeriodOn<T extends EffectivePeriod>(periods: T[], iso: string): T | null {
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
export function sortPeriods<T extends EffectivePeriod>(periods: T[]): T[] {
  return [...periods].sort((a, b) => {
    if (a.dateFrom === null && b.dateFrom === null) {
      return compareNullableEnd(a.dateTo, b.dateTo);
    }
    if (a.dateFrom === null) return -1;
    if (b.dateFrom === null) return 1;
    return a.dateFrom.localeCompare(b.dateFrom) || compareNullableEnd(a.dateTo, b.dateTo);
  });
}

export function periodsOverlap(a: EffectivePeriod, b: EffectivePeriod): boolean {
  const aStartsBeforeBEnd = a.dateFrom === null || b.dateTo === null || a.dateFrom <= b.dateTo;
  const bStartsBeforeAEnd = b.dateFrom === null || a.dateTo === null || b.dateFrom <= a.dateTo;
  return aStartsBeforeBEnd && bStartsBeforeAEnd;
}

/** Первый период, пересекающийся с кандидатом (период с excludeId не учитывается — правка себя). */
export function findOverlappingPeriod<T extends EffectivePeriod & { id?: string }>(
  periods: T[],
  candidate: EffectivePeriod,
  excludeId?: string
): T | null {
  return (
    periods.find(
      (period) =>
        (excludeId === undefined || period.id !== excludeId) && periodsOverlap(period, candidate)
    ) ?? null
  );
}

export type InsertPeriodResult<T> = {
  periods: T[];
  /** Период, который обрезается накануне даты начала нового (null — такого нет). */
  cutPeriod: T | null;
  /** Период, пересекающийся с новым и не являющийся предыдущим: применить нельзя. */
  conflict: T | null;
};

/**
 * «Применить значения с даты»: предыдущий период, действовавший на дату начала,
 * обрезается накануне. При returnPrevious и ограниченном новом периоде прежние
 * значения возвращаются на следующий день после его окончания.
 */
export function insertPeriod<T extends EffectivePeriod & { id?: string }>(
  existing: T[],
  draft: T,
  options: { returnPrevious?: boolean } = {}
): InsertPeriodResult<T> {
  if (draft.dateFrom === null) {
    // «С начала учёта» перекрывает любой уже существующий период; при пустом списке — просто первый период.
    const [first] = sortPeriods(existing);
    if (first) return { periods: existing, cutPeriod: null, conflict: first };
    return { periods: [draft], cutPeriod: null, conflict: null };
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
  return { periods: sortPeriods(next), cutPeriod, conflict: null };
}

/** Стабильная сериализация: не зависит от порядка ключей в JSON (jsonb и формы дают разный порядок). */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'undefined';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(',')}}`;
}

/**
 * Меняют ли новый список периодов значения на прошедших датах.
 * Значение кусочно-постоянно, поэтому сравниваем его на границах периодов, а не на каждом дне.
 * valueOf — какие поля периода составляют его значение (без id и границ).
 * По умолчанию сегодня считается прошедшим днём (учёт рабочего дня идёт за сегодня);
 * для расчёта з/п «применить с сегодняшнего дня» — обычный случай, поэтому там
 * передают includeToday: false.
 */
export function periodsAffectPast<T extends EffectivePeriod>(
  before: T[],
  after: T[],
  todayIso: string,
  valueOf: (period: T) => unknown = (period) => period,
  options: { includeToday?: boolean } = {}
): boolean {
  const includeToday = options.includeToday ?? true;
  const lastProbe = includeToday ? todayIso : addDaysIso(todayIso, -1);
  const dates = new Set<string>();
  let hasOpenStart = false;
  for (const period of [...before, ...after]) {
    if (period.dateFrom === null) hasOpenStart = true;
    else dates.add(period.dateFrom);
    if (period.dateTo !== null) dates.add(addDaysIso(period.dateTo, 1));
  }
  const probes = [...dates].filter((iso) => iso <= lastProbe);
  if (includeToday) probes.push(todayIso);
  // Границ для проб нет, а «с начала учёта» покрывает и прошедшие дни (правка или удаление
  // единственного бессрочного периода) — пробуем последний прошедший день. Создание первого
  // периода прошедшие периоды не меняет — проб не добавляем.
  if (hasOpenStart && probes.length === 0 && before.length > 0) probes.push(lastProbe);
  if (hasOpenStart && probes.length > 0) {
    // Самый ранний сегмент «с начала учёта» — проба накануне его первой границы.
    const earliest = probes.reduce((min, iso) => (iso < min ? iso : min));
    probes.push(addDaysIso(earliest, -1));
  }
  const keyAt = (periods: T[], probe: string) =>
    stableStringify(valueOfAt(findPeriodOn(periods, probe), valueOf));
  return probes.some((probe) => keyAt(before, probe) !== keyAt(after, probe));
}

function valueOfAt<T>(period: T | null, valueOf: (period: T) => unknown): unknown {
  return period ? valueOf(period) : null;
}

/**
 * Непрерывная шкала (общие параметры з/п, ставки направления): периоды идут вплотную
 * без промежутков, ровно один открытый — последний. Возвращает текст ошибки или null.
 */
export function validateContinuousChain(periods: EffectivePeriod[]): string | null {
  const sorted = sortPeriods(periods);
  if (sorted.length === 0) return 'Нужен хотя бы один период';
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]!;
    const cur = sorted[i]!;
    if (prev.dateTo === null) {
      return `Бессрочный период не может идти перед периодом ${describePeriodRange(cur)}`;
    }
    if (cur.dateFrom === null) {
      return `Два периода без даты начала: ${describePeriodRange(prev)} и ${describePeriodRange(cur)}`;
    }
    if (addDaysIso(prev.dateTo, 1) !== cur.dateFrom) {
      return periodsOverlap(prev, cur)
        ? `Периоды пересекаются: ${describePeriodRange(prev)} и ${describePeriodRange(cur)}`
        : `Между периодами ${describePeriodRange(prev)} и ${describePeriodRange(cur)} есть разрыв`;
    }
  }
  const last = sorted[sorted.length - 1]!;
  if (last.dateTo !== null) {
    return `Последний период должен быть бессрочным (${describePeriodRange(last)})`;
  }
  return null;
}

/**
 * Удалить период из непрерывной шкалы, не оставив разрыва: последний — прежний становится
 * бессрочным; средний — прежний продлевается до его конца; первый — у следующего снимается
 * дата начала. Единственный период не удаляется (возвращается исходный список).
 */
export function removeContinuousPeriod<T extends EffectivePeriod & { id?: string }>(
  existing: T[],
  id: string
): T[] {
  if (existing.length <= 1) return existing;
  const sorted = sortPeriods(existing);
  const index = sorted.findIndex((period) => period.id === id);
  if (index < 0) return existing;
  const next = sorted.filter((period) => period.id !== id);
  if (index === sorted.length - 1) {
    // Удалили последний открытый — прежний становится бессрочным
    const previous = next[next.length - 1]!;
    next[next.length - 1] = { ...previous, dateTo: null };
  } else if (index === 0) {
    // Удалили первый — у следующего снимается дата начала
    const [second] = next;
    next[0] = { ...second!, dateFrom: sorted[0]!.dateFrom };
  } else {
    // Средний — прежний продлевается до конца удалённого
    next[index - 1] = { ...next[index - 1]!, dateTo: sorted[index]!.dateTo };
  }
  return next;
}

/** Период на сегодня либо (для непрерывной шкалы без периода на сегодня) последний по дате начала. */
export function currentPeriod<T extends EffectivePeriod>(periods: T[], todayIso: string): T | null {
  return findPeriodOn(periods, todayIso) ?? sortPeriods(periods)[periods.length - 1] ?? null;
}
