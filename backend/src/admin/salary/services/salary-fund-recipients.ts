import type { SalaryCategory } from '@prisma/client';

import { round2 } from '../salary.constants';
import {
  recipientOf,
  type SalaryCalcRow,
  type SalaryFundPart,
  splitFundByShares,
  type FundShare,
} from './salary-calc-rows';
import type { NetTotal } from './salary-calc-aggregates';
import type { SalaryRateResolver } from './salary-rate-resolver';

/**
 * Получатели фондов з/п за период — кто из ведущих специалистов и бригадиров что получил.
 * Получатель берётся на дату каждого события (у строк расчёта — vsParts / brigadierParts);
 * здесь доли строк складываются по людям и сходятся с итогом фонда до копейки.
 */

/**
 * Фонд по получателям: сумма долей строк каждого получателя (возвраты — с минусом, тому,
 * кто вёл на дату возврата), свёрнутая до итога фонда до копейки. У строк налог округляется
 * по отдельности, у итога — один раз, поэтому разница в копейках уходит первым получателям.
 */
function fundByRecipients(
  rows: SalaryCalcRow[],
  key: 'vsParts' | 'brigadierParts',
  total: number,
  totalNet: number,
): SalaryFundPart[] {
  const shares = new Map<string, FundShare>();
  for (const row of rows) {
    for (const part of row[key]) {
      const share = shares.get(part.userId) ?? { ...part, amount: 0, amountNet: 0 };
      share.amount = round2(share.amount + part.amount);
      share.amountNet = round2(share.amountNet + part.amountNet);
      shares.set(part.userId, share);
    }
  }
  return splitFundByShares(total, totalNet, [...shares.values()]).byRecipient;
}

/** Фонд ВС по направлениям за период: итоги направления и разрез по получателям (leads) —
 *  части фонда ведущим специалистам на дату каждого события. */
export function buildVsByCategory(input: {
  rows: SalaryCalcRow[];
  /** Направления в порядке вывода. */
  categories: Array<Pick<SalaryCategory, 'id' | 'code' | 'name'>>;
  resolver: SalaryRateResolver;
  netTotal: NetTotal;
  /** Конец периода расчёта — на него берутся ставка и получатель «для справки». */
  to: Date;
}) {
  const { rows, resolver, netTotal, to } = input;
  return input.categories.map((category) => {
    const categoryRows = rows.filter((row) => row.categoryId === category.id);
    const gross = round2(categoryRows.reduce((s, row) => s + row.vsAmount, 0));
    const net = netTotal(
      gross,
      categoryRows.reduce((s, row) => s + row.vsAmountNet, 0),
    );
    return {
      categoryId: category.id,
      categoryCode: category.code,
      categoryName: category.name,
      // Процент ВС для справки — ставка направления на конец периода расчёта
      vsPercent: resolver.categoryRatesAt(category.id, to).vsPercent,
      gross,
      net,
      // Ведущий на конец периода — для справки (как ставка); начисления — в leads
      ...recipientOf(resolver.leadAt(category.id, to)),
      leads: fundByRecipients(categoryRows, 'vsParts', gross, net),
    };
  });
}

/** Бригадирский фонд за период: итоги и разрез по бригадирам на дату события
 *  (бригадир может совмещать роль замерщика — тогда з/п складывается из обеих частей). */
export function buildBrigadierSummary(input: {
  rows: SalaryCalcRow[];
  resolver: SalaryRateResolver;
  netTotal: NetTotal;
  /** Конец периода расчёта — на него берётся бригадир «для справки». */
  to: Date;
}) {
  const { rows, resolver, netTotal, to } = input;
  // total — синоним фонда (общий пул упразднён; имя оставлено для совместимости
  // со старыми зафиксированными ведомостями).
  const total = round2(rows.reduce((s, row) => s + row.brigadierAmount, 0));
  const totalNet = netTotal(
    total,
    rows.reduce((s, row) => s + row.brigadierAmountNet, 0),
  );
  return {
    // Бригадир на конец периода — для справки; начисления — в brigadiers
    ...recipientOf(resolver.brigadierAt(to)),
    total,
    totalNet,
    brigadiers: fundByRecipients(rows, 'brigadierParts', total, totalNet),
  };
}
