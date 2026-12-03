import {
  addDaysIso,
  currentPeriod,
  findPeriodOn,
  insertPeriod,
  periodsAffectPast,
  removeContinuousPeriod,
  stableStringify,
  validateContinuousChain,
} from './index';

type Params = { id?: string; dateFrom: string | null; dateTo: string | null; tax: number };

const period = (
  id: string,
  dateFrom: string | null,
  dateTo: string | null,
  tax: number
): Params => ({
  id,
  dateFrom,
  dateTo,
  tax,
});

const valueOf = (p: Params) => p.tax;

describe('stableStringify', () => {
  it('не зависит от порядка ключей и различает значения', () => {
    expect(stableStringify({ b: 1, a: [2, { d: 3, c: 4 }] })).toBe(
      stableStringify({ a: [2, { c: 4, d: 3 }], b: 1 })
    );
    expect(stableStringify({ a: 1 })).not.toBe(stableStringify({ a: 2 }));
    expect(stableStringify(null)).toBe('null');
  });
});

describe('validateContinuousChain', () => {
  it('принимает непрерывную шкалу с открытым концом', () => {
    expect(
      validateContinuousChain([
        period('b', '2026-12-15', null, 10),
        period('a', null, '2026-12-14', 8),
      ])
    ).toBeNull();
    expect(validateContinuousChain([period('a', null, null, 8)])).toBeNull();
    expect(validateContinuousChain([period('a', '2026-01-01', null, 8)])).toBeNull();
  });

  it('отклоняет пустой список и закрытый конец', () => {
    expect(validateContinuousChain([])).toContain('хотя бы один');
    expect(validateContinuousChain([period('a', null, '2026-12-31', 8)])).toContain('бессрочным');
  });

  it('отклоняет разрыв и пересечение между соседними периодами', () => {
    expect(
      validateContinuousChain([
        period('a', null, '2026-12-14', 8),
        period('b', '2026-12-16', null, 10),
      ])
    ).toContain('разрыв');
    expect(
      validateContinuousChain([
        period('a', null, '2026-12-14', 8),
        period('b', '2026-12-10', null, 10),
      ])
    ).toContain('пересекаются');
  });

  it('отклоняет бессрочный период не последним и два периода без начала', () => {
    expect(
      validateContinuousChain([period('a', null, null, 8), period('b', '2026-12-10', null, 10)])
    ).toContain('не может идти перед');
    expect(
      validateContinuousChain([period('a', null, '2026-12-09', 8), period('b', null, null, 10)])
    ).toContain('без даты начала');
  });
});

describe('removeContinuousPeriod', () => {
  it('последний открытый период: прежний становится бессрочным', () => {
    const next = removeContinuousPeriod(
      [period('a', null, '2026-11-30', 8), period('b', '2026-12-01', null, 10)],
      'b'
    );
    expect(next).toEqual([period('a', null, null, 8)]);
  });

  it('средний период: прежний продлевается до его конца', () => {
    const next = removeContinuousPeriod(
      [
        period('a', null, '2026-11-30', 8),
        period('b', '2026-12-01', '2026-12-31', 10),
        period('c', '2027-01-01', null, 12),
      ],
      'b'
    );
    expect(next).toEqual([period('a', null, '2026-12-31', 8), period('c', '2027-01-01', null, 12)]);
  });

  it('первый период: у следующего снимается дата начала', () => {
    const next = removeContinuousPeriod(
      [period('a', null, '2026-11-30', 8), period('b', '2026-12-01', null, 10)],
      'a'
    );
    expect(next).toEqual([period('b', null, null, 10)]);
  });

  it('единственный период не удаляется', () => {
    const only = [period('a', null, null, 8)];
    expect(removeContinuousPeriod(only, 'a')).toEqual(only);
  });
});

describe('insertPeriod (непрерывная шкала)', () => {
  it('новая версия «с даты» закрывает прежнюю накануне', () => {
    const result = insertPeriod(
      [period('a', null, null, 8)],
      period(undefined, '2026-12-01', null, 10)
    );
    expect(result.conflict).toBeNull();
    expect(result.periods).toEqual([
      period('a', null, '2026-11-30', 8),
      { id: undefined, dateFrom: '2026-12-01', dateTo: null, tax: 10 },
    ]);
  });

  it('после вставки шкала остаётся непрерывной', () => {
    const result = insertPeriod(
      [period('a', null, '2026-11-30', 8), period('b', '2026-12-01', null, 10)],
      period(undefined, '2026-12-15', '2026-12-31', 12),
      { returnPrevious: true }
    );
    expect(validateContinuousChain(result.periods)).toBeNull();
  });
});

describe('periodsAffectPast с произвольным значением', () => {
  const TODAY = '2026-12-15';

  it('смена налога с будущего числа не затрагивает прошлое', () => {
    const before = [period('a', null, null, 8)];
    const after = [period('a', null, '2026-12-31', 8), period('b', '2027-01-01', null, 10)];
    expect(periodsAffectPast(before, after, TODAY, valueOf)).toBe(false);
  });

  it('смена налога с прошедшей даты затрагивает прошлое', () => {
    const before = [period('a', null, null, 8)];
    const after = [period('a', null, '2026-11-30', 8), period('b', '2026-12-01', null, 10)];
    expect(periodsAffectPast(before, after, TODAY, valueOf)).toBe(true);
  });

  it('изменение только id или границ без смены значения не считается изменением прошлого', () => {
    const before = [period('a', null, null, 8)];
    const after = [period('x', null, null, 8)];
    expect(periodsAffectPast(before, after, TODAY, valueOf)).toBe(false);
  });

  it('includeToday: false — «применить с сегодняшнего дня» не затрагивает прошлое (расчёт з/п)', () => {
    const before = [period('a', null, null, 8)];
    const fromToday = [period('a', null, '2026-12-14', 8), period('b', TODAY, null, 10)];
    expect(periodsAffectPast(before, fromToday, TODAY, valueOf, { includeToday: false })).toBe(
      false
    );
    // По умолчанию сегодня считается прошедшим днём (учёт рабочего дня)
    expect(periodsAffectPast(before, fromToday, TODAY, valueOf)).toBe(true);
    const fromYesterday = [period('a', null, '2026-12-13', 8), period('b', '2026-12-14', null, 10)];
    expect(periodsAffectPast(before, fromYesterday, TODAY, valueOf, { includeToday: false })).toBe(
      true
    );
  });

  it('единственный период без границ: смена значения затрагивает прошлое, то же значение — нет', () => {
    // Границ нет — проба берётся на последний прошедший день (includeToday: false — как в периодах з/п)
    expect(
      periodsAffectPast(
        [period('a', null, null, 8)],
        [period('a', null, null, 10)],
        TODAY,
        valueOf,
        { includeToday: false }
      )
    ).toBe(true);
    expect(
      periodsAffectPast(
        [period('a', null, null, 8)],
        [period('a', null, null, 8)],
        TODAY,
        valueOf,
        { includeToday: false }
      )
    ).toBe(false);
  });
});

describe('currentPeriod', () => {
  it('берёт период на сегодня, иначе последний по дате начала', () => {
    const periods = [period('a', null, '2026-11-30', 8), period('b', '2026-12-01', null, 10)];
    expect(currentPeriod(periods, '2026-12-15')?.id).toBe('b');
    expect(currentPeriod([period('a', null, '2026-11-30', 8)], '2026-12-15')?.id).toBe('a');
    expect(currentPeriod([], '2026-12-15')).toBeNull();
  });
});

describe('addDaysIso / findPeriodOn', () => {
  it('переходит через границы месяцев и находит период на дату', () => {
    expect(addDaysIso('2026-12-01', -1)).toBe('2026-11-30');
    expect(addDaysIso('2026-12-31', 1)).toBe('2027-01-01');
    expect(findPeriodOn([period('a', '2026-12-01', '2026-12-10', 8)], '2026-12-10')?.id).toBe('a');
    expect(findPeriodOn([period('a', '2026-12-01', '2026-12-10', 8)], '2026-12-11')).toBeNull();
  });
});
