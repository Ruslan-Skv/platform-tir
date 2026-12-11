import { describe, expect, it } from '@jest/globals';

import { defaultPackageFormData } from '../form/defaults';
import type { PackageFormData } from '../form/types';
import {
  computePackagePaymentCoverage,
  packagePaymentRemainderRub,
} from './packagePaymentCoverage';
import {
  type PackagePayableBreakdown,
  computePackagePayableBreakdown,
} from './packagePaymentTotals';

function breakdown(
  mainContractRub: number | null,
  addendumTotals: Array<number | null>
): PackagePayableBreakdown {
  return {
    mainContractRub,
    addendumTotalsRub: addendumTotals.map((totalRub, i) => ({
      slotIndex1: i + 1,
      totalRub,
    })),
    grandTotalRub:
      mainContractRub == null
        ? null
        : mainContractRub + addendumTotals.reduce<number>((acc, t) => acc + (t ?? 0), 0),
  };
}

describe('computePackagePaymentCoverage', () => {
  it('окончательный расчёт одной суммой закрывает договор и положительные Д/с (перелив)', () => {
    const cov = computePackagePaymentCoverage(breakdown(100_000, [10_000]), [
      { amount: '110000', paymentType: 'FINAL' },
    ] as never);
    expect(cov.mainFullyCovered).toBe(true);
    expect(cov.mainPaidPct).toBe(100);
    const ds = cov.addendums[0]!;
    expect(ds.coveredRub).toBe(10_000);
    expect(ds.paidPct).toBe(100);
    expect(ds.fullyCovered).toBe(true);
  });

  it('перелив распределяется на Д/с по порядку номеров', () => {
    const cov = computePackagePaymentCoverage(breakdown(100_000, [10_000, 5_000]), [
      { amount: '112000', paymentType: 'FINAL' },
    ] as never);
    const ds1 = cov.addendums[0]!;
    const ds2 = cov.addendums[1]!;
    expect(ds1.fullyCovered).toBe(true);
    expect(ds2.coveredRub).toBe(2_000);
    expect(ds2.fullyCovered).toBe(false);
  });

  it('отдельная оплата Д/с + расчёт по договору тоже закрывают всё', () => {
    const cov = computePackagePaymentCoverage(breakdown(100_000, [10_000]), [
      { amount: '10000', paymentType: 'AMENDMENT', addendumNumber: 1 },
      { amount: '100000', paymentType: 'FINAL' },
    ] as never);
    expect(cov.mainFullyCovered).toBe(true);
    expect(cov.addendums[0]!.fullyCovered).toBe(true);
  });

  it('отрицательный Д/с уменьшает сумму договора и не требует оплаты', () => {
    const cov = computePackagePaymentCoverage(breakdown(48_520, [-1_000]), [
      { amount: '47520', paymentType: 'FINAL' },
    ] as never);
    expect(cov.effectiveMainRub).toBe(47_520);
    expect(cov.mainFullyCovered).toBe(true);
    expect(cov.mainPaidPct).toBe(100);
    const ds = cov.addendums[0]!;
    expect(ds.reducesContract).toBe(true);
    expect(ds.fullyCovered).toBe(true);
    expect(cov.journalTotalRub).toBe(47_520);
  });

  it('возврат уменьшает оплаченное по договору', () => {
    const cov = computePackagePaymentCoverage(breakdown(100_000, []), [
      { amount: '100000', paymentType: 'FINAL' },
      { amount: '30000', paymentType: 'REFUND' },
    ] as never);
    expect(cov.contractPaidRub).toBe(70_000);
    expect(cov.mainFullyCovered).toBe(false);
    expect(cov.mainRemainderRub).toBe(30_000);
  });

  it('Д/с с неизвестным итогом не считается оплаченным', () => {
    const cov = computePackagePaymentCoverage(breakdown(100_000, [null]), [
      { amount: '100000', paymentType: 'FINAL' },
    ] as never);
    expect(cov.addendums[0]!.fullyCovered).toBe(false);
    expect(cov.addendums[0]!.payableRub).toBeNull();
  });

  it('договор 1931р-5: оплачены суммы из Д/с — всё закрыто, остаток ровно 0', () => {
    // Д/с №2 в печати — 1 154 ₽ (4 500 − 3 346,50); клиент заплатил ровно её.
    const base = defaultPackageFormData();
    const form: PackageFormData = {
      ...base,
      contract: { ...base.contract, totalAmount: '110 167' },
      addendumSlotCount: 2,
      addendumSlots: base.addendumSlots.map((slot, i) =>
        i === 0
          ? {
              ...slot,
              status: 'SIGNED' as const,
              snapshot: { total: 15696, rooms: [] },
              excludedSnapshot: { total: 6400, rooms: [] },
            }
          : i === 1
            ? {
                ...slot,
                status: 'SIGNED' as const,
                snapshot: { total: 4500, rooms: [] },
                excludedSnapshot: { total: 3346.5, rooms: [] },
              }
            : slot
      ) as PackageFormData['addendumSlots'],
    };
    const payable = computePackagePayableBreakdown(form);
    const cov = computePackagePaymentCoverage(payable, [
      { amount: '78000', paymentType: 'PREPAYMENT' },
      { amount: '9296', paymentType: 'AMENDMENT', addendumNumber: 1 },
      { amount: '1154', paymentType: 'AMENDMENT', addendumNumber: 2 },
      { amount: '32167', paymentType: 'FINAL' },
    ] as never);

    expect(cov.mainFullyCovered).toBe(true);
    expect(cov.addendums.map((a) => a.fullyCovered)).toEqual([true, true]);
    expect(cov.journalTotalRub).toBe(120617);
    // Сводка «Оплата по договору»: раньше «Итого» показывал остаток −1 ₽ (−0,50).
    expect(packagePaymentRemainderRub(payable.grandTotalRub!, cov.journalTotalRub)).toBe(0);
    expect(
      cov.addendums.map((a) => packagePaymentRemainderRub(a.payableRub!, a.coveredRub))
    ).toEqual([0, 0]);
  });
});

describe('packagePaymentRemainderRub', () => {
  it('расхождение в пределах допуска округления (±0,50 ₽) — ровно 0', () => {
    expect(packagePaymentRemainderRub(1153.5, 1154)).toBe(0);
    expect(packagePaymentRemainderRub(1153.5, 1153)).toBe(0);
    // Дробный шум суммирования не должен показываться как «−0 ₽».
    expect(packagePaymentRemainderRub(0.1 + 0.2, 0.3)).toBe(0);
  });

  it('реальный остаток и переплата сохраняются', () => {
    expect(packagePaymentRemainderRub(1000, 900)).toBe(100);
    expect(packagePaymentRemainderRub(1000, 1100)).toBe(-100);
    expect(packagePaymentRemainderRub(1000, 999)).toBe(1);
  });
});
