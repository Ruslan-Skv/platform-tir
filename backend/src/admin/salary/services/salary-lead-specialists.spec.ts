import { buildLeadSpecialistTotals } from './salary-lead-specialists';
import type { SalaryMaterialsRow } from './salary-materials-rows';

/**
 * netTotal расчёта — нарочно с другим налогом (10%), чем у фондов (8%): так видно,
 * применяется ли к итогу единый множитель или складываются суммы фондов.
 */
const netTotal = (gross: number) => Math.round(gross * 0.9 * 100) / 100;

const fund = (userId: string, categoryName: string, gross: number) => ({
  userId,
  userName: `Ведущий-${userId}`,
  categoryName,
  gross,
  // Сумма «нет» фонда: налог 8%
  net: Math.round(gross * 0.92 * 100) / 100,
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
  it('несколько направлений одного ведущего складываются; «нет» — через netTotal расчёта', () => {
    const totals = buildLeadSpecialistTotals(
      [fund('lead1', 'Окна', 1000), fund('lead1', 'Двери', 500), fund('lead2', 'Ремонт', 300)],
      [],
      netTotal,
    );
    expect(totals).toEqual([
      {
        userId: 'lead1',
        userName: 'Ведущий-lead1',
        categories: ['Окна', 'Двери'],
        amount: 1500,
        amountNet: 1350,
      },
      {
        userId: 'lead2',
        userName: 'Ведущий-lead2',
        categories: ['Ремонт'],
        amount: 300,
        amountNet: 270,
      },
    ]);
  });

  it('фонд «Материалов» без налога прибавляется своим итогом — единый множитель не применяется', () => {
    const [lead] = buildLeadSpecialistTotals(
      [fund('lead1', 'Окна', 1000)],
      [payment('lead1', 700)],
      netTotal,
    );
    expect(lead).toEqual({
      userId: 'lead1',
      userName: 'Ведущий-lead1',
      categories: ['Окна', 'Материалы'],
      amount: 1700,
      // 920 (Окна за вычетом налога 8%) + 700 («Материалы» без налога) — не 1700 × 10% и не × 8%
      amountNet: 1620,
    });
  });

  it('фонд «Материалов» с включённым налогом входит уже за вычетом', () => {
    const [lead] = buildLeadSpecialistTotals(
      [],
      [payment('lead1', 700, { vsAmountNet: 644 })],
      netTotal,
    );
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
      netTotal,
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
      netTotal,
    );
    expect(totals.map((t) => [t.userId, t.categories, t.amount, t.amountNet])).toEqual([
      ['lead1', ['Окна'], 1050, 945],
      ['lead2', ['Окна'], 450, 405],
    ]);
  });

  it('ведущий по «Материалам» не назначен или фонда нет — начисление никому не уходит', () => {
    expect(buildLeadSpecialistTotals([], [payment(null, 700)], netTotal)).toEqual([]);
    expect(buildLeadSpecialistTotals([], [payment('lead1', 0)], netTotal)).toEqual([]);
  });

  it('фонды направлений без получателя или с нулевым итогом не учитываются', () => {
    expect(
      buildLeadSpecialistTotals(
        [{ ...fund('', 'Окна', 1000), userId: '' }, fund('lead1', 'Двери', 0)],
        [],
        netTotal,
      ),
    ).toEqual([]);
  });

  it('сортировка — по убыванию начислений', () => {
    const totals = buildLeadSpecialistTotals(
      [fund('lead1', 'Окна', 100), fund('lead2', 'Двери', 5000)],
      [],
      netTotal,
    );
    expect(totals.map((t) => t.userId)).toEqual(['lead2', 'lead1']);
  });
});
