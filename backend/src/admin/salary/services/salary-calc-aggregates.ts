import type { SalaryCategory } from '@prisma/client';

import { round2 } from '../salary.constants';
import type { SalaryCalcRow } from './salary-calc-rows';
import type { SalaryMaterialsRow } from './salary-materials-rows';

/**
 * Агрегации строк расчёта за период — чистые функции без обращений к БД: правило «нет»
 * сумм периода, личные начисления менеджеров и замерщиков, начисления офисов × направления,
 * статистика договоров.
 */

/** Итог «нет» сумм: gross — начислено, netSum — сумма «нет» слагаемых (налог даты события). */
export type NetTotal = (gross: number, netSum: number) => number;

/**
 * Налог на события периода: если он не менялся, суммы «нет» считаются как раньше —
 * умножением округлённого итога на множитель; если менялся внутри периода —
 * суммой нет-сумм строк (у каждой свой налог на дату события).
 */
export function netTotalOf(rows: SalaryCalcRow[]): NetTotal {
  const periodNetFactor = rows[0]?.netFactor;
  const uniformTax =
    periodNetFactor !== undefined && rows.every((r) => r.netFactor === periodNetFactor);
  return (gross, netSum) => round2(uniformTax ? gross * (periodNetFactor as number) : netSum);
}

type ManagerTotal = {
  managerId: string | null;
  managerName: string;
  amount: number;
  contractsCount: number;
  /** Из них — оплаты «Материалов» журнала ДП. */
  materialsPaymentsCount: number;
};

type SurveyorTotal = {
  surveyorId: string | null;
  surveyorName: string;
  amount: number;
  /** К выплате (налог удержан на дату каждого события). */
  amountNet: number;
  contractsCount: number;
};

/** Личные начисления менеджеров и замерщиков за период — по убыванию начислений. */
export function aggregateByPeople(input: {
  rows: SalaryCalcRow[];
  materialsRows: SalaryMaterialsRow[];
  netTotal: NetTotal;
}) {
  const { rows, materialsRows, netTotal } = input;
  const byManager = new Map<string, ManagerTotal>();
  const bySurveyor = new Map<string, SurveyorTotal>();

  /** Зачесть менеджеру долю з/п — по договору или по оплате «Материалов». */
  const creditManager = (
    credit: { userId: string | null; userName: string | null; amount: number },
    source: 'contract' | 'payment',
  ) => {
    if (!credit.userName) return;
    const key = credit.userId ?? `name:${credit.userName}`;
    const agg = byManager.get(key) ?? {
      managerId: credit.userId,
      managerName: credit.userName,
      amount: 0,
      contractsCount: 0,
      materialsPaymentsCount: 0,
    };
    agg.amount = round2(agg.amount + credit.amount);
    if (source === 'contract') agg.contractsCount += 1;
    else agg.materialsPaymentsCount += 1;
    byManager.set(key, agg);
  };
  // Оплаты «Материалов»: доля менеджера записи (в подмену — подменяющего на дату оплаты).
  for (const row of materialsRows) {
    if (row.managerAmount !== 0) creditManager(row.creditedManagers[0]!, 'payment');
  }

  for (const row of rows) {
    // Личная з/п менеджера — по договорам с известным менеджером. В период
    // подмены доли отсутствующего начисляются подменяющему (creditedManagers).
    const creditParts =
      row.creditedManagers.length > 0
        ? row.creditedManagers
        : [{ userId: row.managerId, userName: row.managerName, amount: row.managerAmount }];
    for (const credit of creditParts) creditManager(credit, 'contract');
    // Личная з/п замерщика — только где замерщик известен (amount уже 0 без замера);
    // отрицательные суммы (возвраты по доп. соглашениям) уменьшают итог.
    if (row.surveyorName && row.surveyorAmount !== 0) {
      const key = row.surveyorId ?? `name:${row.surveyorName}`;
      const agg = bySurveyor.get(key) ?? {
        surveyorId: row.surveyorId,
        surveyorName: row.surveyorName,
        amount: 0,
        amountNet: 0,
        contractsCount: 0,
      };
      agg.amount = round2(agg.amount + row.surveyorAmount);
      agg.amountNet = round2(agg.amountNet + row.surveyorAmountNet);
      agg.contractsCount += 1;
      bySurveyor.set(key, agg);
    }
  }

  return {
    /** Сумма личных начислений менеджеров (налог с менеджеров не удерживается). */
    managerPersonalTotal: round2(Array.from(byManager.values()).reduce((s, m) => s + m.amount, 0)),
    byManager: Array.from(byManager.values()).sort((a, b) => b.amount - a.amount),
    bySurveyor: Array.from(bySurveyor.values())
      .sort((a, b) => b.amount - a.amount)
      .map((s) => ({ ...s, amountNet: netTotal(s.amount, s.amountNet) })),
  };
}

type OfficeCategoryTotal = {
  categoryId: string;
  categoryCode: string;
  categoryName: string;
  managerAmount: number;
  surveyorAmount: number;
  surveyorAmountNet: number;
  vsAmount: number;
  vsAmountNet: number;
  brigadierAmount: number;
  brigadierAmountNet: number;
  signedCount: number;
  signedAmount: number;
  closedCount: number;
  closedAmount: number;
  contractsCount: number;
};

/** Начисления офисов × направления за период: офисы по имени, направления внутри офиса —
 *  в порядке categories; суммы «нет» — по правилу периода. */
export function aggregateByOffice(input: {
  rows: SalaryCalcRow[];
  categories: Array<Pick<SalaryCategory, 'id'>>;
  netTotal: NetTotal;
}) {
  const { rows, categories, netTotal } = input;
  const byOffice = new Map<
    string,
    { officeId: string; officeName: string; byCategory: Map<string, OfficeCategoryTotal> }
  >();

  for (const row of rows) {
    const office = byOffice.get(row.officeId) ?? {
      officeId: row.officeId,
      officeName: row.officeName,
      byCategory: new Map<string, OfficeCategoryTotal>(),
    };
    const cat = office.byCategory.get(row.categoryId) ?? {
      categoryId: row.categoryId,
      categoryCode: row.categoryCode,
      categoryName: row.categoryName,
      managerAmount: 0,
      surveyorAmount: 0,
      surveyorAmountNet: 0,
      vsAmount: 0,
      vsAmountNet: 0,
      brigadierAmount: 0,
      brigadierAmountNet: 0,
      signedCount: 0,
      signedAmount: 0,
      closedCount: 0,
      closedAmount: 0,
      contractsCount: 0,
    };
    cat.managerAmount = round2(cat.managerAmount + row.managerAmount);
    cat.surveyorAmount = round2(cat.surveyorAmount + row.surveyorAmount);
    cat.surveyorAmountNet = round2(cat.surveyorAmountNet + row.surveyorAmountNet);
    cat.vsAmount = round2(cat.vsAmount + row.vsAmount);
    cat.vsAmountNet = round2(cat.vsAmountNet + row.vsAmountNet);
    cat.brigadierAmount = round2(cat.brigadierAmount + row.brigadierAmount);
    cat.brigadierAmountNet = round2(cat.brigadierAmountNet + row.brigadierAmountNet);
    cat.contractsCount += 1;
    if (row.signedInPeriod) {
      cat.signedCount += 1;
      cat.signedAmount = round2(cat.signedAmount + row.baseAmount);
    }
    if (row.closedInPeriod) {
      cat.closedCount += 1;
      cat.closedAmount = round2(cat.closedAmount + row.baseAmount + row.extraBillsAmount);
    }
    office.byCategory.set(row.categoryId, cat);
    byOffice.set(row.officeId, office);
  }

  return Array.from(byOffice.values())
    .map((office) => {
      const cats = Array.from(office.byCategory.values());
      return {
        officeId: office.officeId,
        officeName: office.officeName,
        byCategory: categories
          .map((c) => office.byCategory.get(c.id))
          .filter((c): c is OfficeCategoryTotal => !!c)
          .map((c) => ({
            ...c,
            surveyorAmountNet: netTotal(c.surveyorAmount, c.surveyorAmountNet),
            vsAmountNet: netTotal(c.vsAmount, c.vsAmountNet),
            brigadierAmountNet: netTotal(c.brigadierAmount, c.brigadierAmountNet),
          })),
        totals: {
          vsAmount: round2(cats.reduce((s, c) => s + c.vsAmount, 0)),
          vsAmountNet: netTotal(
            round2(cats.reduce((s, c) => s + c.vsAmount, 0)),
            cats.reduce((s, c) => s + c.vsAmountNet, 0),
          ),
          brigadierAmount: round2(cats.reduce((s, c) => s + c.brigadierAmount, 0)),
          brigadierAmountNet: netTotal(
            round2(cats.reduce((s, c) => s + c.brigadierAmount, 0)),
            cats.reduce((s, c) => s + c.brigadierAmountNet, 0),
          ),
        },
      };
    })
    .sort((a, b) => a.officeName.localeCompare(b.officeName));
}

/** Статистика договоров периода: сколько заключено и закрыто и на какую сумму. */
export function contractStats(rows: SalaryCalcRow[]) {
  return {
    signedCount: rows.filter((r) => r.signedInPeriod).length,
    signedAmount: round2(
      rows.filter((r) => r.signedInPeriod).reduce((s, r) => s + r.baseAmount, 0),
    ),
    closedCount: rows.filter((r) => r.closedInPeriod).length,
    closedAmount: round2(
      rows
        .filter((r) => r.closedInPeriod)
        .reduce((s, r) => s + r.baseAmount + r.extraBillsAmount, 0),
    ),
  };
}
