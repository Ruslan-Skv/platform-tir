import { MATERIALS_LABEL, round2 } from '../salary.constants';
import type { SalaryMaterialsRow } from './salary-materials-rows';

/** З/п ведущего специалиста за период по всем его источникам. */
export type SalaryLeadSpecialistTotal = {
  userId: string;
  userName: string | null;
  /** Источники фонда: направления договоров и/или «Материалы». */
  categories: string[];
  amount: number;
  amountNet: number;
};

/** Фонд ВС одного направления, начисленный одному получателю за период (строка vsByCategory.leads). */
export type CategoryVsFund = {
  userId: string;
  userName: string | null;
  categoryName: string;
  gross: number;
  net: number;
};

/**
 * З/п ведущих специалистов — по получателям фондов ВС направлений (один сотрудник может вести
 * несколько направлений; при смене ведущего внутри периода фонд направления делится между
 * прежним и новым — по ведущему на дату каждого события) и фонда ВС «Материалов» (ведущий
 * специалист по «Материалам» на дату каждой оплаты).
 * Сумма «нет» по направлениям — netTotal расчёта (единый налог периода либо сумма нет-сумм);
 * фонд «Материалов» прибавляется своим итогом: налог по нему удерживается по чекбоксу,
 * поэтому к итогу с «Материалами» единый множитель периода не применяется.
 */
export function buildLeadSpecialistTotals(
  categoryFunds: CategoryVsFund[],
  materialsRows: Array<
    Pick<SalaryMaterialsRow, 'leadUserId' | 'leadUserName' | 'vsAmount' | 'vsAmountNet'>
  >,
  netTotal: (gross: number, netSum: number) => number,
): SalaryLeadSpecialistTotal[] {
  const byUser = new Map<string, SalaryLeadSpecialistTotal & { hasMaterials: boolean }>();
  const groupOf = (userId: string, userName: string | null) => {
    const existing = byUser.get(userId);
    if (existing) return existing;
    const created = {
      userId,
      userName,
      categories: [],
      amount: 0,
      amountNet: 0,
      hasMaterials: false,
    };
    byUser.set(userId, created);
    return created;
  };
  for (const fund of categoryFunds) {
    if (!fund.userId || fund.gross <= 0) continue;
    const group = groupOf(fund.userId, fund.userName);
    group.categories.push(fund.categoryName);
    group.amount = round2(group.amount + fund.gross);
    group.amountNet = round2(group.amountNet + fund.net);
  }
  // «Материалы»: получатель каждой оплаты — ведущий по «Материалам» на дату оплаты
  for (const row of materialsRows) {
    if (!row.leadUserId || row.vsAmount <= 0) continue;
    const group = groupOf(row.leadUserId, row.leadUserName);
    group.categories.push(MATERIALS_LABEL);
    group.amount = round2(group.amount + row.vsAmount);
    group.amountNet = round2(group.amountNet + row.vsAmountNet);
    group.hasMaterials = true;
  }
  return [...byUser.values()]
    .sort((a, b) => b.amount - a.amount)
    .map((e) => ({
      userId: e.userId,
      userName: e.userName,
      // Источник — один раз в списке: оплат «Материалов» одному ведущему может быть много
      categories: [...new Set(e.categories)],
      amount: e.amount,
      amountNet: e.hasMaterials ? round2(e.amountNet) : netTotal(e.amount, e.amountNet),
    }));
}
