import { normalizePartyName } from '../../common/utils/counterparty-name.util';
import { type MatchCandidate, findAmountSubset, findSuggestion } from './reconciliation-matching';

const NO_PARTY = normalizePartyName(null);

function candidate(
  id: string,
  remainder: number,
  fields: { date?: string; matchesCounterparty?: boolean } = {},
): MatchCandidate {
  return {
    id,
    date: fields.date ?? '2026-11-12',
    remainder,
    customer: NO_PARTY,
    matchesCounterparty: fields.matchesCounterparty ?? false,
  };
}

describe('findSuggestion', () => {
  it('одна оплата точно равна зачислению', () => {
    const match = findSuggestion([candidate('a', 5000), candidate('b', 3000)], 3000);
    expect(match?.reason).toBe('exact');
    expect(match?.candidates.map((c) => c.id)).toEqual(['b']);
  });

  it('из оплат одинаковой суммы предпочитает ту, где совпал контрагент', () => {
    const match = findSuggestion(
      [candidate('a', 5000), candidate('b', 5000, { matchesCounterparty: true })],
      5000,
    );
    expect(match?.candidates.map((c) => c.id)).toEqual(['b']);
  });

  it('все оплаты одного дня тем же способом', () => {
    const match = findSuggestion(
      [candidate('a', 25000), candidate('b', 6608), candidate('c', 300, { date: '2026-11-10' })],
      31608,
    );
    expect(match?.reason).toBe('day');
    expect(match?.candidates.map((c) => c.id).sort()).toEqual(['a', 'b']);
  });

  it('все оплаты окна зачисления', () => {
    const match = findSuggestion(
      [candidate('a', 1000, { date: '2026-11-10' }), candidate('b', 200, { date: '2026-11-11' })],
      1200,
    );
    expect(match?.reason).toBe('window');
    expect(match?.candidates.length).toBe(2);
  });

  it('оплаты одного контрагента за окно, в том числе в разные дни', () => {
    const match = findSuggestion(
      [
        candidate('a', 25000, { matchesCounterparty: true }),
        candidate('b', 6608, { date: '2026-11-11', matchesCounterparty: true }),
        candidate('c', 9000),
      ],
      31608,
    );
    expect(match?.reason).toBe('counterparty');
    expect(match?.candidates.map((c) => c.id).sort()).toEqual(['a', 'b']);
  });

  it('часть оплат одного дня, когда остальные пришли другим зачислением', () => {
    const match = findSuggestion(
      [candidate('a', 25000), candidate('b', 6608), candidate('c', 5000)],
      31608,
    );
    expect(match?.reason).toBe('subset');
    expect(match?.candidates.map((c) => c.id).sort()).toEqual(['a', 'b']);
  });

  it('одна оплата с копеечным расхождением предлагается как точная', () => {
    const match = findSuggestion([candidate('a', 5000.4), candidate('b', 3000)], 5000);
    expect(match?.reason).toBe('exact');
    expect(match?.candidates.map((c) => c.id)).toEqual(['a']);
  });

  it('ничего не предлагает, когда суммы не складываются', () => {
    expect(findSuggestion([candidate('a', 100), candidate('b', 200)], 350)).toBeNull();
    expect(findSuggestion([], 100)).toBeNull();
  });
});

describe('findSuggestion — запасной вариант с другим способом оплаты', () => {
  const base = [candidate('a', 25000), candidate('b', 6608)];

  it('не предлагает без совпавшего контрагента', () => {
    expect(findSuggestion(base, 31608, { crossType: true })).toBeNull();
  });

  it('предлагает оплаты контрагента одним набором — в один день или в разные', () => {
    const sameDay = findSuggestion(
      base.map((c) => ({ ...c, matchesCounterparty: true })),
      31608,
      { crossType: true },
    );
    expect(sameDay?.reason).toBe('day');
    expect(sameDay?.candidates.length).toBe(2);

    // Дни разные, и у контрагента есть лишняя оплата — помогает только сумма по контрагенту.
    const acrossDays = findSuggestion(
      [
        { ...base[0]!, matchesCounterparty: true },
        { ...base[1]!, date: '2026-11-11', matchesCounterparty: true },
        candidate('c', 9000, { matchesCounterparty: true }),
      ],
      31608,
      { crossType: true },
    );
    expect(acrossDays?.reason).toBe('counterparty');
    expect(acrossDays?.candidates.map((c) => c.id).sort()).toEqual(['a', 'b']);
  });

  it('предлагает одну оплату с совпавшим контрагентом, но не по округлению', () => {
    const exact = findSuggestion([candidate('a', 31608, { matchesCounterparty: true })], 31608, {
      crossType: true,
    });
    expect(exact?.reason).toBe('exact');

    const nearMiss = findSuggestion(
      [candidate('a', 31608.4, { matchesCounterparty: true })],
      31608,
      { crossType: true },
    );
    expect(nearMiss).toBeNull();
  });
});

describe('findAmountSubset', () => {
  it('ищет от коротких наборов к длинным', () => {
    const candidates = [candidate('a', 100), candidate('b', 200), candidate('c', 300)];
    expect(findAmountSubset(candidates, 300, 3)?.map((c) => c.id)).toEqual(['a', 'b']);
    expect(
      findAmountSubset(candidates, 600, 3)
        ?.map((c) => c.id)
        .sort(),
    ).toEqual(['a', 'b', 'c']);
  });

  it('не даёт набор из одной оплаты и не превышает лимит размера', () => {
    const candidates = [candidate('a', 100), candidate('b', 200)];
    expect(findAmountSubset(candidates, 100, 4)).toBeNull();
    expect(findAmountSubset(candidates, 300, 1)).toBeNull();
  });

  it('не перебирает слишком большой список', () => {
    const candidates = Array.from({ length: 81 }, (_, i) => candidate(`m${i}`, 100 + i));
    expect(findAmountSubset(candidates, 100000, 4)).toBeNull();
  });
});
