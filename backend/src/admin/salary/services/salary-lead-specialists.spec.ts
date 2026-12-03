import { buildLeadSpecialistTotals } from './salary-lead-specialists';
import type { SalaryMaterialsRow } from './salary-materials-rows';

/** Фонд ВС направления за период, начисленный одному получателю (разрез leads с направлением). */
const fund = (userId: string, categoryName: string, amount: number) => ({
  userId,
  userName: `Ведущий-${userId}`,
  categoryName,
  amount,
  // Сумма «к выплате» — за вычетом налога на дату события (8%)
  amountNet: Math.round(amount * 0.92 * 100) / 100,
});

/** Оплата «Материалов»: фонд ВС и его получатель — ведущий по «Материалам» на дату оплаты. */
const payment = (
  leadUserId: string | null,
  vsAmount: number,
  fields: Partial<SalaryMaterialsRow> = {},
): Pick<SalaryMaterialsRow, 'leadUserId' | 'leadUserName' | 'vsAmount' | 'vsAmountNet'> => ({
  leadUserId,
  leadUserName: leadUserId ? `Ведущий-${leadUserId}` : null,
  vsAmount,
  vsAmountNet: vsAmount,
  ...fields,
});

describe('buildLeadSpecialistTotals — з/п ведущих специалистов', () => {
  it('несколько направлений одного ведущего складываются; «к выплате» — сумма фондов', () => {
    const totals = buildLeadSpecialistTotals(
      [fund('lead1', 'Окна', 1000), fund('lead1', 'Двери', 500), fund('lead2', 'Ремонт', 300)],
      [],
    );
    expect(totals).toEqual([
      {
        userId: 'lead1',
        userName: 'Ведущий-lead1',
        categories: ['Окна', 'Двери'],
        amount: 1500,
        amountNet: 1380,
      },
      {
        userId: 'lead2',
        userName: 'Ведущий-lead2',
        categories: ['Ремонт'],
        amount: 300,
        amountNet: 276,
      },
    ]);
  });

  it('«к выплате» не выводится из начисленного заново: у каждого фонда налог своей даты', () => {
    // Окна — 8%, Двери — 10% на даты событий: 920 + 450, а не 1500 × 0.92 и не × 0.9
    const [lead] = buildLeadSpecialistTotals(
      [fund('lead1', 'Окна', 1000), { ...fund('lead1', 'Двери', 500), amountNet: 450 }],
      [],
    );
    expect(lead).toMatchObject({ amount: 1500, amountNet: 1370 });
  });

  it('фонд «Материалов» без налога прибавляется своим итогом', () => {
    const [lead] = buildLeadSpecialistTotals(
      [fund('lead1', 'Окна', 1000)],
      [payment('lead1', 700)],
    );
    expect(lead).toEqual({
      userId: 'lead1',
      userName: 'Ведущий-lead1',
      categories: ['Окна', 'Материалы'],
      amount: 1700,
      // 920 (Окна за вычетом налога 8%) + 700 («Материалы» без налога)
      amountNet: 1620,
    });
  });

  it('фонд «Материалов» с включённым налогом входит уже за вычетом', () => {
    const [lead] = buildLeadSpecialistTotals([], [payment('lead1', 700, { vsAmountNet: 644 })]);
    expect(lead).toEqual({
      userId: 'lead1',
      userName: 'Ведущий-lead1',
      categories: ['Материалы'],
      amount: 700,
      amountNet: 644,
    });
  });

  it('ведущий по «Материалам» сменился внутри периода — оплаты делятся по датам оплат', () => {
    const totals = buildLeadSpecialistTotals(
      [],
      [payment('lead1', 300), payment('lead2', 500), payment('lead2', 100)],
    );
    expect(totals.map((t) => [t.userId, t.amount, t.categories])).toEqual([
      ['lead2', 600, ['Материалы']],
      ['lead1', 300, ['Материалы']],
    ]);
  });

  it('смена ведущего направления внутри периода — фонд направления делится между ними', () => {
    const totals = buildLeadSpecialistTotals(
      [fund('lead1', 'Окна', 1050), fund('lead2', 'Окна', 450)],
      [],
    );
    expect(totals.map((t) => [t.userId, t.categories, t.amount, t.amountNet])).toEqual([
      ['lead1', ['Окна'], 1050, 966],
      ['lead2', ['Окна'], 450, 414],
    ]);
  });

  it('возврат по договорам уменьшает итог того, кто вёл на дату возврата', () => {
    // Жалюзи: прежнему ведущему — события до смены, новому достался возврат
    const totals = buildLeadSpecialistTotals(
      [fund('lead1', 'Жалюзи', 2000), fund('lead2', 'Жалюзи', -5000), fund('lead2', 'Окна', 3000)],
      [],
    );
    expect(totals).toEqual([
      {
        userId: 'lead1',
        userName: 'Ведущий-lead1',
        categories: ['Жалюзи'],
        amount: 2000,
        amountNet: 1840,
      },
      {
        userId: 'lead2',
        userName: 'Ведущий-lead2',
        categories: ['Жалюзи', 'Окна'],
        amount: -2000,
        amountNet: -1840,
      },
    ]);
  });

  it('возврат оплаты «Материалов» уменьшает итог ведущего на её дату', () => {
    const totals = buildLeadSpecialistTotals([], [payment('lead1', 5000), payment('lead2', -2000)]);
    expect(totals.map((t) => [t.userId, t.amount, t.amountNet])).toEqual([
      ['lead1', 5000, 5000],
      ['lead2', -2000, -2000],
    ]);
  });

  it('ведущий по «Материалам» не назначен или фонда нет — начисление никому не уходит', () => {
    expect(buildLeadSpecialistTotals([], [payment(null, 700), payment(null, -700)])).toEqual([]);
    expect(buildLeadSpecialistTotals([], [payment('lead1', 0)])).toEqual([]);
  });

  it('фонды направлений без получателя или с нулевым итогом не учитываются', () => {
    expect(
      buildLeadSpecialistTotals(
        [{ ...fund('', 'Окна', 1000), userId: '' }, fund('lead1', 'Двери', 0)],
        [],
      ),
    ).toEqual([]);
  });

  it('сортировка — по убыванию начислений, отрицательные — в конце', () => {
    const totals = buildLeadSpecialistTotals(
      [fund('lead1', 'Окна', 100), fund('lead2', 'Двери', 5000), fund('lead3', 'Жалюзи', -50)],
      [],
    );
    expect(totals.map((t) => t.userId)).toEqual(['lead2', 'lead1', 'lead3']);
  });
});
