import { buildLeadSpecialistTotals } from './salary-lead-specialists';
import type { SalaryMaterialsSummary } from './salary-materials-rows';

/**
 * netTotal расчёта — нарочно с другим налогом (10%), чем у фондов (8%): так видно,
 * применяется ли к итогу единый множитель или складываются суммы фондов.
 */
const netTotal = (gross: number) => Math.round(gross * 0.9 * 100) / 100;

const fund = (userId: string | null, categoryName: string, gross: number) => ({
  userId,
  userName: userId ? `Ведущий-${userId}` : null,
  categoryName,
  gross,
  // Сумма «нет» фонда: налог 8%
  net: Math.round(gross * 0.92 * 100) / 100,
});

const materials = (fields: Partial<SalaryMaterialsSummary> = {}): SalaryMaterialsSummary => ({
  managerPercent: 3,
  vsPercent: 2,
  taxEnforced: false,
  leadSpecialistUserId: 'lead1',
  leadSpecialistName: 'Ведущий-lead1',
  paymentsAmount: 35000,
  managerAmount: 1050,
  vsAmount: 700,
  vsAmountNet: 700,
  ...fields,
});

describe('buildLeadSpecialistTotals — з/п ведущих специалистов', () => {
  it('несколько направлений одного ведущего складываются; «нет» — через netTotal расчёта', () => {
    const totals = buildLeadSpecialistTotals(
      [fund('lead1', 'Окна', 1000), fund('lead1', 'Двери', 500), fund('lead2', 'Ремонт', 300)],
      materials({ leadSpecialistUserId: null }),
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
    const [lead] = buildLeadSpecialistTotals([fund('lead1', 'Окна', 1000)], materials(), netTotal);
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
      materials({ taxEnforced: true, vsAmountNet: 644 }),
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

  it('ведущий по «Материалам» не назначен или фонда нет — начисление никому не уходит', () => {
    expect(
      buildLeadSpecialistTotals([], materials({ leadSpecialistUserId: null }), netTotal),
    ).toEqual([]);
    expect(
      buildLeadSpecialistTotals([], materials({ vsAmount: 0, vsAmountNet: 0 }), netTotal),
    ).toEqual([]);
  });

  it('фонды направлений без получателя или с нулевым итогом не учитываются', () => {
    expect(
      buildLeadSpecialistTotals(
        [fund(null, 'Окна', 1000), fund('lead1', 'Двери', 0)],
        materials({ leadSpecialistUserId: null }),
        netTotal,
      ),
    ).toEqual([]);
  });

  it('сортировка — по убыванию начислений', () => {
    const totals = buildLeadSpecialistTotals(
      [fund('lead1', 'Окна', 100), fund('lead2', 'Двери', 5000)],
      materials({ leadSpecialistUserId: null }),
      netTotal,
    );
    expect(totals.map((t) => t.userId)).toEqual(['lead2', 'lead1']);
  });
});
