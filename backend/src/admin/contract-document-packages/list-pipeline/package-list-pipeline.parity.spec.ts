import { ContractDocumentPackageKind } from '@prisma/client';

import { loadParityFixture } from '../../../common/testing/parity-fixture';
import {
  applyContractDiscountToAmount,
  resolveAddendumSlotDiscountPercent,
  resolveContractDiscountPercent,
} from '../shared/package-discount';
import {
  computeAddendumSlotTotalRub,
  computePackageSignedAddendaTotalRub,
  computePayableBreakdown,
  computePaymentAllocations,
  explainPackageListPipelineStatus,
  inferWindowsPrepayment70StartDate,
  type PackageListPaymentRow,
} from './package-list-pipeline-status';

/**
 * Паритет формул договора с фронтендом на общих фикстурах `parity-fixtures/`:
 * те же входы и ожидания проверяет фронтенд (`views/admin/ContractDocuments/packages/platform/__tests__/parity*.test.ts`).
 */

type DiscountCase = {
  name: string;
  contract: { discountType?: string; discountPercent?: string; discountAmount?: string | number };
  estimateTotal: number | null;
  slots?: Array<{
    discountType?: string;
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

const discountFixture = loadParityFixture<{ cases: DiscountCase[] }>('contract-discount');
const allocationsFixture = loadParityFixture<{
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
const prepaymentFixture = loadParityFixture<{
  cases: Array<{
    name: string;
    grandTotalRub: number | null;
    rows: PaymentRow[];
    expected: string | null;
  }>;
}>('windows-prepayment-70');
const payableFixture = loadParityFixture<{
  cases: Array<{
    name: string;
    kind: ContractDocumentPackageKind;
    formData: Record<string, unknown>;
    expected: {
      mainContractRub: number | null;
      addendumTotalsRub: Array<{ slotIndex1: number; totalRub: number | null }>;
      grandTotalRub: number | null;
    };
  }>;
}>('payable-breakdown');
const signedFixture = loadParityFixture<{
  cases: Array<{
    name: string;
    kind: ContractDocumentPackageKind;
    formData: Record<string, unknown>;
    expected: { perSlotRub: Array<number | null>; totalRub: number };
  }>;
}>('signed-addenda');
const coverageFixture = loadParityFixture<{
  cases: Array<{
    name: string;
    kind: ContractDocumentPackageKind;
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

const round6 = (value: number | null) => (value == null ? null : Math.round(value * 1e6) / 1e6);

describe('паритет с фронтендом: скидки договора и Д/с (contract-discount.json)', () => {
  it.each(discountFixture.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const contractPercent = resolveContractDiscountPercent(
      c.contract,
      c.estimateTotal == null ? null : { total: c.estimateTotal },
    );
    expect(round6(contractPercent)).toBe(c.expected.contractPercent);

    const slotPercents = (c.slots ?? []).map((slot) =>
      resolveAddendumSlotDiscountPercent(
        { ...slot, snapshot: slot.snapshotTotal == null ? null : { total: slot.snapshotTotal } },
        contractPercent,
      ),
    );
    expect(slotPercents.map((p) => round6(p))).toEqual(c.expected.slotPercents);
  });

  it('фактор скидки обрезает процент до 0…100 и не даёт отрицательных сумм', () => {
    expect(applyContractDiscountToAmount(1000, 150)).toBe(0);
    expect(applyContractDiscountToAmount(1000, -10)).toBe(1000);
    expect(applyContractDiscountToAmount(-500, 10)).toBe(0);
  });
});

describe('паритет с фронтендом: распределение оплат по основаниям (payment-allocations.json)', () => {
  it.each(allocationsFixture.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const result = computePaymentAllocations(c.rows);
    expect(round6(result.contractPaidRub)).toBe(c.expected.contractPaidRub);
    expect(
      Object.fromEntries([...result.byAddendum.entries()].map(([k, v]) => [String(k), round6(v)])),
    ).toEqual(c.expected.byAddendum);
    expect(round6(result.journalTotal)).toBe(c.expected.journalTotalRub);
  });
});

describe('паритет с фронтендом: дата выхода на 70% по «Окнам» (windows-prepayment-70.json)', () => {
  it.each(prepaymentFixture.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    expect(inferWindowsPrepayment70StartDate(c.rows, c.grandTotalRub)).toBe(c.expected);
  });
});

describe('паритет с фронтендом: сумма к оплате (payable-breakdown.json)', () => {
  it.each(payableFixture.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const result = computePayableBreakdown(c.kind, c.formData);
    expect(round6(result.mainContractRub)).toBe(c.expected.mainContractRub);
    expect(
      result.addendumTotalsRub.map((a) => ({
        slotIndex1: a.slotIndex1,
        totalRub: round6(a.totalRub),
      })),
    ).toEqual(c.expected.addendumTotalsRub);
    expect(round6(result.grandTotalRub)).toBe(c.expected.grandTotalRub);
  });
});

describe('паритет с фронтендом: сумма подписанных Д/с (signed-addenda.json)', () => {
  it.each(signedFixture.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const slots = Array.isArray(c.formData.addendumSlots) ? c.formData.addendumSlots : [];
    const contractDiscountPct = resolveContractDiscountPercent(
      c.formData.contract as { discountPercent?: string },
      (c.formData.estimate as { snapshot?: { total?: number } } | undefined)?.snapshot,
    );
    const signedLike = (slot: Record<string, unknown>) =>
      slot.status === 'SIGNED' || slot.status === 'PAID';
    const perSlot = slots.map((raw) => {
      const slot = raw as Record<string, unknown>;
      return slot && signedLike(slot)
        ? computeAddendumSlotTotalRub(c.kind, slot, contractDiscountPct)
        : null;
    });
    expect(perSlot).toEqual(c.expected.perSlotRub);
    expect(computePackageSignedAddendaTotalRub(c.kind, c.formData)).toBe(c.expected.totalRub);
  });
});

describe('паритет с фронтендом: покрытие оплат (payment-coverage.json)', () => {
  it.each(coverageFixture.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const explain = explainPackageListPipelineStatus({
      kind: c.kind,
      status: 'CONTRACT_CONCLUDED',
      formData: c.formData,
      payments: c.payments as PackageListPaymentRow[],
    });
    expect(round6(explain.allocations.contractPaidRub)).toBe(c.expected.contractPaidRub);
    expect(round6(explain.allocations.journalTotalRub)).toBe(c.expected.journalTotalRub);
    expect(round6(explain.allocations.effectiveMainRub)).toBe(c.expected.effectiveMainRub);
    expect(round6(explain.allocations.mainCoveredRub)).toBe(c.expected.mainCoveredRub);
    expect(explain.flags.mainFullyCovered).toBe(c.expected.mainFullyCovered);
    expect(
      explain.addendumCards.map((card) => ({
        slotIndex1: card.slotIndex1,
        totalRub: round6(card.totalRub),
        payableRub: round6(card.payableRub),
        ownPaidRub: card.ownPaidRub,
        coveredRub: round6(card.coveredRub),
        fullyCovered: card.fullyPaid,
        reducesContract: card.reducesContract,
      })),
    ).toEqual(c.expected.addendums);
  });
});
