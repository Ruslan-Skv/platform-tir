import { loadParityFixture } from '@/shared/lib/parity/loadParityFixture';

import { contractsListSignedAddendumRub } from '../../pages/contracts/list/contractsListUtils';
import { defaultPackageFormData } from '../form/defaults';
import {
  applyPackageContractDiscountToAmount,
  resolveAddendumSlotDiscount,
  resolveContractDiscount,
} from '../form/packageContractDiscount';
import type { PackageFormData } from '../form/types';
import {
  computePackagePaymentAllocations,
  inferWindowsPrepayment70StartDate,
} from '../hub/pipeline/packagePipeline';
import { computePackagePaymentCoverage } from '../payments/packagePaymentCoverage';
import { computePackagePayableBreakdown } from '../payments/packagePaymentTotals';

/**
 * Паритет формул договора с бэкендом на общих фикстурах `parity-fixtures/`: те же входы
 * и ожидания проверяет бэкенд (`list-pipeline/package-list-pipeline.parity.spec.ts`).
 * formData в фикстурах — частичный JSON (как в БД); недостающие поля — значения формы по умолчанию.
 */

function deepMerge<T>(base: T, patch: unknown): T {
  if (Array.isArray(base) && Array.isArray(patch)) {
    return patch.map((item, i) => deepMerge(base[i], item)) as unknown as T;
  }
  if (
    base &&
    typeof base === 'object' &&
    !Array.isArray(base) &&
    patch &&
    typeof patch === 'object' &&
    !Array.isArray(patch)
  ) {
    const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
    for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
      out[key] = key in out ? deepMerge(out[key], value) : value;
    }
    return out as unknown as T;
  }
  return patch as unknown as T;
}

const buildForm = (patch: Record<string, unknown>): PackageFormData =>
  deepMerge(
    defaultPackageFormData() as unknown as Record<string, unknown>,
    patch
  ) as unknown as PackageFormData;

const round6 = (value: number | null) => (value == null ? null : Math.round(value * 1e6) / 1e6);

type DiscountCase = {
  name: string;
  contract: {
    discountType?: 'PERCENT' | 'AMOUNT';
    discountPercent?: string;
    discountAmount?: string;
  };
  estimateTotal: number | null;
  slots?: Array<{
    discountType?: 'INHERIT' | 'PERCENT' | 'AMOUNT';
    discountPercent?: string;
    discountAmount?: string;
    snapshotTotal?: number;
  }>;
  expected: { contractPercent: number; slotPercents: number[] };
};

type PaymentRow = {
  amount: string | number;
  paymentType?: string | null;
  addendumNumber?: number | null;
  paymentDate?: string | null;
};

describe('паритет с бэкендом: скидки договора и Д/с (contract-discount.json)', () => {
  const fixture = loadParityFixture<{ cases: DiscountCase[] }>('contract-discount');

  it.each(fixture.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const base = defaultPackageFormData();
    const slots = (c.slots ?? []).map((slot) => ({
      ...base.addendumSlots[0],
      discountType: slot.discountType,
      discountPercent: slot.discountPercent ?? '',
      discountAmount: slot.discountAmount,
      snapshot: slot.snapshotTotal == null ? null : { total: slot.snapshotTotal, rooms: [] },
    }));
    const form = {
      ...base,
      contract: {
        ...base.contract,
        discountType: c.contract.discountType ?? 'PERCENT',
        discountPercent: c.contract.discountPercent ?? '',
        discountAmount: c.contract.discountAmount ?? '',
      },
      estimate: {
        ...base.estimate,
        snapshot: c.estimateTotal == null ? null : { total: c.estimateTotal, rooms: [] },
      },
      addendumSlotCount: slots.length,
      addendumSlots: base.addendumSlots.map(
        (slot, i) => slots[i] ?? slot
      ) as PackageFormData['addendumSlots'],
    };

    expect(round6(resolveContractDiscount(form).percent)).toBe(c.expected.contractPercent);
    expect(
      c.expected.slotPercents.map((_, i) => round6(resolveAddendumSlotDiscount(form, i).percent))
    ).toEqual(c.expected.slotPercents);
  });

  it('фактор скидки обрезает процент до 0…100 и не даёт отрицательных сумм', () => {
    expect(applyPackageContractDiscountToAmount(1000, 150)).toBe(0);
    expect(applyPackageContractDiscountToAmount(1000, -10)).toBe(1000);
    expect(applyPackageContractDiscountToAmount(-500, 10)).toBe(0);
  });
});

describe('паритет с бэкендом: распределение оплат по основаниям (payment-allocations.json)', () => {
  const fixture = loadParityFixture<{
    cases: Array<{
      name: string;
      rows: PaymentRow[];
      expected: {
        contractPaidRub: number;
        byAddendum: Record<string, number>;
        journalTotalRub: number;
      };
    }>;
  }>('payment-allocations');

  it.each(fixture.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const result = computePackagePaymentAllocations(c.rows as never);
    expect(round6(result.contractPaidRub)).toBe(c.expected.contractPaidRub);
    expect(
      Object.fromEntries([...result.byAddendum.entries()].map(([k, v]) => [String(k), round6(v)]))
    ).toEqual(c.expected.byAddendum);
    expect(
      round6(result.contractPaidRub + [...result.byAddendum.values()].reduce((a, b) => a + b, 0))
    ).toBe(c.expected.journalTotalRub);
  });
});

describe('паритет с бэкендом: дата выхода на 70% по «Окнам» (windows-prepayment-70.json)', () => {
  const fixture = loadParityFixture<{
    cases: Array<{
      name: string;
      grandTotalRub: number | null;
      rows: PaymentRow[];
      expected: string | null;
    }>;
  }>('windows-prepayment-70');

  it.each(fixture.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    expect(inferWindowsPrepayment70StartDate(c.rows as never, c.grandTotalRub)).toBe(c.expected);
  });
});

describe('паритет с бэкендом: сумма к оплате (payable-breakdown.json)', () => {
  const fixture = loadParityFixture<{
    cases: Array<{
      name: string;
      kind: Parameters<typeof computePackagePayableBreakdown>[1];
      formData: Record<string, unknown>;
      expected: {
        mainContractRub: number | null;
        addendumTotalsRub: Array<{ slotIndex1: number; totalRub: number | null }>;
        grandTotalRub: number | null;
      };
    }>;
  }>('payable-breakdown');

  it.each(fixture.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const result = computePackagePayableBreakdown(buildForm(c.formData), c.kind);
    expect(round6(result.mainContractRub)).toBe(c.expected.mainContractRub);
    expect(
      result.addendumTotalsRub.map((a) => ({
        slotIndex1: a.slotIndex1,
        totalRub: round6(a.totalRub),
      }))
    ).toEqual(c.expected.addendumTotalsRub);
    expect(round6(result.grandTotalRub)).toBe(c.expected.grandTotalRub);
  });
});

describe('паритет с бэкендом: сумма подписанных Д/с (signed-addenda.json)', () => {
  const fixture = loadParityFixture<{
    cases: Array<{
      name: string;
      kind: Parameters<typeof contractsListSignedAddendumRub>[2];
      formData: Record<string, unknown>;
      expected: { perSlotRub: Array<number | null>; totalRub: number };
    }>;
  }>('signed-addenda');

  it.each(fixture.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const form = buildForm(c.formData);
    const count = Number(c.formData.addendumSlotCount ?? 0);
    const perSlot: Array<number | null> = [];
    for (let i = 0; i < count; i++) perSlot.push(contractsListSignedAddendumRub(form, i, c.kind));
    expect(perSlot).toEqual(c.expected.perSlotRub);
    expect(perSlot.reduce((sum, v) => sum + (v ?? 0), 0)).toBe(c.expected.totalRub);
  });
});

describe('паритет с бэкендом: покрытие оплат (payment-coverage.json)', () => {
  const fixture = loadParityFixture<{
    cases: Array<{
      name: string;
      kind: Parameters<typeof computePackagePayableBreakdown>[1];
      formData: Record<string, unknown>;
      payments: PaymentRow[];
      expected: {
        contractPaidRub: number;
        journalTotalRub: number;
        effectiveMainRub: number | null;
        mainCoveredRub: number;
        mainFullyCovered: boolean;
        addendums: Array<{
          slotIndex1: number;
          totalRub: number;
          payableRub: number;
          ownPaidRub: number;
          coveredRub: number;
          fullyCovered: boolean;
          reducesContract: boolean;
        }>;
      };
    }>;
  }>('payment-coverage');

  it.each(fixture.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const breakdown = computePackagePayableBreakdown(buildForm(c.formData), c.kind);
    const coverage = computePackagePaymentCoverage(breakdown, c.payments as never);
    expect(coverage.contractPaidRub).toBe(c.expected.contractPaidRub);
    expect(coverage.journalTotalRub).toBe(c.expected.journalTotalRub);
    expect(round6(coverage.effectiveMainRub)).toBe(c.expected.effectiveMainRub);
    expect(round6(coverage.mainCoveredRub)).toBe(c.expected.mainCoveredRub);
    expect(coverage.mainFullyCovered).toBe(c.expected.mainFullyCovered);
    expect(
      coverage.addendums
        .filter((a) => a.totalRub != null)
        .map((a) => ({
          slotIndex1: a.slotIndex1,
          totalRub: round6(a.totalRub),
          payableRub: round6(a.payableRub),
          ownPaidRub: a.ownPaidRub,
          coveredRub: round6(a.coveredRub),
          fullyCovered: a.fullyCovered,
          reducesContract: a.reducesContract,
        }))
    ).toEqual(c.expected.addendums);
  });
});
