import type { NormalizedPartyName } from '../../common/utils/counterparty-name.util';

/**
 * Движок автоподбора сопоставлений «зачисление банка ↔ оплаты ДП».
 *
 * Работает с лёгкими кандидатами (не с записями БД): остаток оплаты, дата и
 * заказчик. Способ оплаты уже учтён отбором кандидатов, здесь — только суммы,
 * дни и совпадение контрагента.
 */

export type SuggestionReason =
  /** Одна оплата той же суммой. */
  | 'exact'
  /** Все оплаты одного дня. */
  | 'day'
  /** Все оплаты окна зачисления. */
  | 'window'
  /** Оплаты одного контрагента за окно (клиент платил частями — пришёл одним переводом). */
  | 'counterparty'
  /** Часть оплат одного дня. */
  | 'subset';

export type MatchCandidate = {
  id: string;
  /** Дата оплаты (YYYY-MM-DD). */
  date: string;
  /** Непокрытый остаток оплаты. */
  remainder: number;
  /** Заказчик оплаты — для сопоставления с контрагентом зачисления. */
  customer: NormalizedPartyName;
  /** Заказчик оплаты совпадает с контрагентом зачисления. */
  matchesCounterparty: boolean;
};

export type GroupMatch = { candidates: MatchCandidate[]; reason: SuggestionReason };

/** Допуск сравнения сумм (половина копейки). */
const EPS = 0.005;

/** Максимум оплат в наборе: часть оплат дня / оплаты одного контрагента. */
const DAY_SUBSET_MAX_SIZE = 4;
const PARTY_SUBSET_MAX_SIZE = 6;

/** Перебор наборов ограничен: оплат дня много, комбинации растут взрывно. */
const SUBSET_MAX_CANDIDATES = 80;
const SUBSET_NODE_BUDGET = 200_000;

function amountsEqual(a: number, b: number): boolean {
  return Math.abs(a - b) <= EPS;
}

function sumOf(list: MatchCandidate[]): number {
  return list.reduce((acc, candidate) => acc + candidate.remainder, 0);
}

/** Из равнозначных кандидатов — тот, где совпал контрагент. */
function preferCounterparty(list: MatchCandidate[]): MatchCandidate | undefined {
  return list.find((candidate) => candidate.matchesCounterparty) ?? list[0];
}

/** Оплаты одного дня; дни от поздних к ранним. */
function groupByDayDesc(candidates: MatchCandidate[]): MatchCandidate[][] {
  const byDay = new Map<string, MatchCandidate[]>();
  for (const candidate of candidates) {
    const list = byDay.get(candidate.date) ?? [];
    list.push(candidate);
    byDay.set(candidate.date, list);
  }
  return [...byDay.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([, list]) => list);
}

/**
 * Минимальный набор из двух и более оплат, в сумме дающий target ровно
 * (null — не нашлось). Наборы перебираются от коротких к длинным в порядке
 * списка, поэтому первыми проверяются кандидаты с совпавшим контрагентом.
 */
export function findAmountSubset(
  candidates: MatchCandidate[],
  target: number,
  maxSize: number,
): MatchCandidate[] | null {
  const count = candidates.length;
  if (count < 2 || count > SUBSET_MAX_CANDIDATES) return null;

  // Минимум и максимум остатка в «хвосте» списка — отсечение бесперспективных ветвей.
  const suffixMin: number[] = new Array(count + 1).fill(Infinity);
  const suffixMax: number[] = new Array(count + 1).fill(-Infinity);
  for (let i = count - 1; i >= 0; i -= 1) {
    suffixMin[i] = Math.min(suffixMin[i + 1], candidates[i].remainder);
    suffixMax[i] = Math.max(suffixMax[i + 1], candidates[i].remainder);
  }

  let budget = SUBSET_NODE_BUDGET;
  const picked: MatchCandidate[] = [];
  const search = (start: number, acc: number, size: number): boolean => {
    if (picked.length === size) return amountsEqual(acc, target);
    budget -= 1;
    if (budget < 0) return false;
    const needed = size - picked.length;
    for (let i = start; i <= count - needed; i += 1) {
      // Даже нужное число самых малых остатков не даст target — дальше только больше.
      if (acc + needed * suffixMin[i] > target + EPS) break;
      // Даже нужное число самых больших остатков не наберёт target — дальше только меньше.
      if (acc + needed * suffixMax[i] < target - EPS) break;
      picked.push(candidates[i]);
      if (search(i + 1, acc + candidates[i].remainder, size)) return true;
      picked.pop();
      if (budget < 0) return false;
    }
    return false;
  };

  for (let size = 2; size <= Math.min(maxSize, count); size += 1) {
    if (search(0, 0, size)) return picked.slice();
  }
  return null;
}

/**
 * Подобрать набор оплат под остаток зачисления. Кандидаты уже отобраны
 * по способу оплаты и окну зачисления и отсортированы по датам; от порядка
 * списка зависит, какой из равнозначных наборов будет предложен.
 *
 * @param options.crossType запасной вариант, когда способ оплат не совпадает
 *   с типом зачисления: кандидаты подтверждаются только контрагентом, потому
 *   перебор «части оплат дня» и округления не применяется.
 */
export function findSuggestion(
  candidates: MatchCandidate[],
  target: number,
  options: { crossType?: boolean } = {},
): GroupMatch | null {
  // Запасной вариант: способ оплат не совпадает с типом зачисления, поэтому
  // учитываются только оплаты с совпавшим контрагентом.
  const crossType = options.crossType === true;
  const pool = crossType
    ? candidates.filter((candidate) => candidate.matchesCounterparty)
    : candidates;
  if (pool.length === 0) return null;

  // 1) Одно зачисление ↔ одна оплата той же суммой (самый частый случай).
  const exact = pool.filter((candidate) => amountsEqual(candidate.remainder, target));
  const exactBest = preferCounterparty(exact);
  if (exactBest) return { candidates: [exactBest], reason: 'exact' };

  const daysDesc = groupByDayDesc(pool);

  // 2) Групповое зачисление: все оплаты одного дня тем же способом.
  for (const dayList of daysDesc) {
    if (amountsEqual(sumOf(dayList), target)) return { candidates: dayList, reason: 'day' };
  }

  // 3) Все оплаты окна в сумме дают зачисление (накопилось за несколько дней).
  if (pool.length >= 2 && amountsEqual(sumOf(pool), target)) {
    return { candidates: pool, reason: 'window' };
  }

  // 4) Оплаты одного контрагента за окно в сумме дают зачисление: клиент платил
  //    частями (по двум основаниям), а на счёт пришёл одним переводом.
  const party = pool.filter((candidate) => candidate.matchesCounterparty);
  if (party.length >= 2) {
    const subset = findAmountSubset(party, target, PARTY_SUBSET_MAX_SIZE);
    if (subset) return { candidates: subset, reason: 'counterparty' };
  }

  if (crossType) return null;

  // 5) Часть оплат одного дня в сумме дают зачисление (остальные пришли другим).
  for (const dayList of daysDesc) {
    const subset = findAmountSubset(dayList, target, DAY_SUBSET_MAX_SIZE);
    if (subset) return { candidates: subset, reason: 'subset' };
  }

  // 6) Одна оплата с расхождением менее 1 ₽ (округления стоимостей):
  //    точного совпадения нет, но разница копеечная — предлагаем сопоставить
  //    с пометкой; при фиксации связь урежется до зачисления с note.
  const nearMiss = preferCounterparty(
    pool.filter((candidate) => Math.abs(candidate.remainder - target) < 1),
  );
  return nearMiss ? { candidates: [nearMiss], reason: 'exact' } : null;
}
