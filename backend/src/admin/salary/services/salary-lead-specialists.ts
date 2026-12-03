import { MATERIALS_LABEL, round2 } from '../salary.constants';
import type { SalaryFundPart } from './salary-calc-rows';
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

/** Фонд ВС одного направления, начисленный одному получателю за период (разрез leads
 *  строки vsByCategory вместе с названием направления). */
export type CategoryVsFund = SalaryFundPart & { categoryName: string };

/**
 * З/п ведущих специалистов — по получателям фондов ВС направлений (один сотрудник может вести
 * несколько направлений; при смене ведущего внутри периода фонд направления делится между
 * прежним и новым — по ведущему на дату каждого события) и фонда ВС «Материалов» (ведущий
 * специалист по «Материалам» на дату каждой оплаты). Суммы — «к выплате»: налог уже удержан
 * (у «Материалов» — по чекбоксу налога). Возвраты — отрицательные фонды и оплаты — уменьшают
 * итог того, кто вёл на их дату.
 */
export function buildLeadSpecialistTotals(
  categoryFunds: CategoryVsFund[],
  materialsRows: Array<
    Pick<SalaryMaterialsRow, 'leadUserId' | 'leadUserName' | 'vsAmount' | 'vsAmountNet'>
  >,
): SalaryLeadSpecialistTotal[] {
  const byUser = new Map<string, SalaryLeadSpecialistTotal>();
  const groupOf = (userId: string, userName: string | null) => {
    const existing = byUser.get(userId);
    if (existing) return existing;
    const created = { userId, userName, categories: [], amount: 0, amountNet: 0 };
    byUser.set(userId, created);
    return created;
  };
  for (const fund of categoryFunds) {
    if (!fund.userId || (fund.amount === 0 && fund.amountNet === 0)) continue;
    const group = groupOf(fund.userId, fund.userName);
    group.categories.push(fund.categoryName);
    group.amount = round2(group.amount + fund.amount);
    group.amountNet = round2(group.amountNet + fund.amountNet);
  }
  // «Материалы»: получатель каждой оплаты — ведущий по «Материалам» на дату оплаты
  for (const row of materialsRows) {
    if (!row.leadUserId || (row.vsAmount === 0 && row.vsAmountNet === 0)) continue;
    const group = groupOf(row.leadUserId, row.leadUserName);
    group.categories.push(MATERIALS_LABEL);
    group.amount = round2(group.amount + row.vsAmount);
    group.amountNet = round2(group.amountNet + row.vsAmountNet);
  }
  return [...byUser.values()]
    .sort((a, b) => b.amount - a.amount)
    .map((e) => ({
      userId: e.userId,
      userName: e.userName,
      // Источник — один раз в списке: оплат «Материалов» одному ведущему может быть много
      categories: [...new Set(e.categories)],
      amount: e.amount,
      amountNet: round2(e.amountNet),
    }));
}
