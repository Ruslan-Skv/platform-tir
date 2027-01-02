import { loadParityFixture } from '@/shared/lib/parity/loadParityFixture';

import { ceilingsCornersQtyByCeiling } from '../../families/product-like/ceilings/ceilingsSpecification';
import {
  buildFinalEstimateDiscountFactors,
  buildFinalEstimateSummary,
} from '../editor/shared/finalEstimateSummary';
import {
  buildCeilingsCornersWorkOrderLines,
  computeFinalWorkOrderLineAccrual,
  resolveFinalWorkOrderCoefficients,
  resolveFinalWorkOrderLineGrade,
} from '../editor/shared/finalEstimateWorkOrderAccrual';
import { defaultPackageFormData } from '../form/defaults';
import type { PackageFormData } from '../form/types';
import { getPackageWorkOrderDistributionInfo } from '../hub/workOrders/packageWorkOrderDistribution';

jest.mock('../../../styles/work-order-distribution.module.css', () => ({
  workOrderDistributedFull: 'a',
  workOrderDistributedPartial: 'b',
}));

/**
 * Паритет начислений мастерам с бэкендом (`installer-settlements/installer-accrual.ts`)
 * на общих фикстурах `parity-fixtures/`.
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

const round6 = (value: number) => Math.round(value * 1e6) / 1e6;

type RowsCase = {
  name: string;
  formData: Record<string, unknown>;
  expected: {
    rows: Array<{
      key: string;
      quantity: number;
      amount: number;
      sourceAmounts: Array<{ source: string | number; amount: number }>;
    }>;
    distribution: { status: 'full' | 'partial' | null; totalRows: number; assignedRows: number };
  };
};

type AccrualCase = {
  name: string;
  kind: string;
  formData: Record<string, unknown>;
  installerGrades: Record<string, string>;
  productMarkupPercent?: number;
  ceilingsCornerPrice?: number | null;
  expected: { installers: Record<string, { totalRub: number; lineCount: number }> };
};

describe('паритет с бэкендом: строки итоговой сметы (final-estimate-rows.json)', () => {
  const fixture = loadParityFixture<{ cases: RowsCase[] }>('final-estimate-rows');

  it.each(fixture.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const form = buildForm(c.formData);
    const summary = buildFinalEstimateSummary(form);
    const rows = [...summary.rows]
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((row) => ({
        key: row.key,
        quantity: round6(row.quantity),
        amount: round6(row.amount),
        sourceAmounts: row.sourceAmounts.map((part) => ({
          source: part.source,
          amount: round6(part.amount),
        })),
      }));
    expect(rows).toEqual(c.expected.rows);
    expect(getPackageWorkOrderDistributionInfo(form)).toEqual(c.expected.distribution);
  });
});

describe('паритет с бэкендом: начислено мастерам (installer-accrual.json)', () => {
  const fixture = loadParityFixture<{ cases: AccrualCase[] }>('installer-accrual');

  it.each(fixture.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const form = buildForm(c.formData);
    const product = c.kind !== 'REPAIR';
    const coefficients = resolveFinalWorkOrderCoefficients({
      taxPercent: form.workOrder.taxPercent,
      markupPercent: form.workOrder.markupPercent,
      gradeIncreasePercent: form.workOrder.gradeIncreasePercent,
      isProductDirectionPackage: product,
      productMarkupPercent: c.productMarkupPercent ?? 0,
    });
    const { factorFor } = buildFinalEstimateDiscountFactors(form);
    const summary = buildFinalEstimateSummary(form);
    const assignments = c.formData.finalEstimateInstallerAssignments as
      | Record<string, { installerId?: string }>
      | undefined;

    const totals = new Map<string, { total: number; lineCount: number }>();
    const add = (installerId: string, amount: number) => {
      const prev = totals.get(installerId) ?? { total: 0, lineCount: 0 };
      prev.total += amount;
      prev.lineCount += 1;
      totals.set(installerId, prev);
    };

    for (const row of summary.rows) {
      const installerId = assignments?.[row.key]?.installerId;
      if (!installerId?.trim()) continue;
      const gradeIncreasePercent = resolveFinalWorkOrderLineGrade({
        coefficients,
        resolvedGrade: c.installerGrades[installerId] ?? null,
      });
      const { adjustedAmount } = computeFinalWorkOrderLineAccrual({
        line: row,
        factorFor,
        coefficients,
        gradeIncreasePercent,
      });
      add(installerId, adjustedAmount);
    }

    const roomNames = [...new Set(summary.rows.map((row) => row.roomName))].sort((a, b) =>
      a.localeCompare(b, 'ru')
    );
    const corners = buildCeilingsCornersWorkOrderLines({
      isProductDirectionPackage: product,
      cornerPrice: c.ceilingsCornerPrice ?? null,
      quantitiesByCeiling: ceilingsCornersQtyByCeiling(form.ceilingsSpecification),
      roomNames,
      lineKeyPrefix: 'ceilings-corners',
    });
    for (const cornersRow of corners) {
      const installerId = assignments?.[cornersRow.key]?.installerId;
      if (!installerId?.trim()) continue;
      add(installerId, cornersRow.amount);
    }

    const actual = Object.fromEntries(
      [...totals.entries()].map(([id, v]) => [
        id,
        { totalRub: Math.round(v.total * 100) / 100, lineCount: v.lineCount },
      ])
    );
    expect(actual).toEqual(c.expected.installers);
  });
});
