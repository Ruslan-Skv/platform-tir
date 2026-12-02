import { MATERIALS_LABEL, round2 } from '../salary.constants';
import type { SalaryMaterialsSummary } from './salary-materials-rows';

/** З/п ведущего специалиста за период по всем его источникам. */
export type SalaryLeadSpecialistTotal = {
  userId: string;
  userName: string | null;
  /** Источники фонда: направления договоров и/или «Материалы». */
  categories: string[];
  amount: number;
  amountNet: number;
};

/** Фонд ВС направления за период (строка vsByCategory расчёта). */
export type CategoryVsFund = {
  userId: string | null;
  userName: string | null;
  categoryName: string;
  gross: number;
  net: number;
};

/**
 * З/п ведущих специалистов — по получателям фондов ВС направлений (один сотрудник может вести
 * несколько направлений) и фонда ВС «Материалов» (ведущий специалист по «Материалам»).
 * Сумма «нет» по направлениям — netTotal расчёта (единый налог периода либо сумма нет-сумм);
 * фонд «Материалов» прибавляется своим итогом: налог по нему удерживается по чекбоксу,
 * поэтому к итогу с «Материалами» единый множитель периода не применяется.
 */
export function buildLeadSpecialistTotals(
  categoryFunds: CategoryVsFund[],
  materials: SalaryMaterialsSummary,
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
  if (materials.leadSpecialistUserId && materials.vsAmount > 0) {
    const group = groupOf(materials.leadSpecialistUserId, materials.leadSpecialistName);
    group.categories.push(MATERIALS_LABEL);
    group.amount = round2(group.amount + materials.vsAmount);
    group.amountNet = round2(group.amountNet + materials.vsAmountNet);
    group.hasMaterials = true;
  }
  return [...byUser.values()]
    .sort((a, b) => b.amount - a.amount)
    .map((e) => ({
      userId: e.userId,
      userName: e.userName,
      categories: e.categories,
      amount: e.amount,
      amountNet: e.hasMaterials ? round2(e.amountNet) : netTotal(e.amount, e.amountNet),
    }));
}
