import { ContractDocumentPackageKind } from '@prisma/client';

import { loadParityFixture } from '../../common/testing/parity-fixture';
import { InstallerGradeResolver } from './installer-grade-resolver';
import {
  buildFinalEstimateRows,
  computeInstallerAccrual,
  computePackageWorkOrderDistribution,
} from './installer-accrual';

/**
 * Паритет начислений мастерам и разрядов с фронтендом на общих фикстурах `parity-fixtures/`:
 * те же входы и ожидания проверяет фронтенд (`platform/editor/shared/__tests__/parity*.test.ts`,
 * `shared/lib/installer-grades`).
 */

const round6 = (value: number) => Math.round(value * 1e6) / 1e6;

type RowsCase = {
  name: string;
  formData: Record<string, unknown>;
  expected: {
    rows: Array<{
      key: string;
      quantity: number;
      amount: number;
      sourceAmounts: Array<{ source: string; amount: number }>;
    }>;
    distribution: { status: 'full' | 'partial' | null; totalRows: number; assignedRows: number };
  };
};

const rowsFixture = loadParityFixture<{ cases: RowsCase[] }>('final-estimate-rows');

describe('паритет с фронтендом: строки итоговой сметы (final-estimate-rows.json)', () => {
  it.each(rowsFixture.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    // BE-строка хранит только части по источникам; количество строки — производная от них.
    const rows = [...buildFinalEstimateRows(c.formData)]
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((row) => ({
        key: row.key,
        amount: round6(row.sourceAmounts.reduce((sum, part) => sum + part.amount, 0)),
        sourceAmounts: row.sourceAmounts.map((part) => ({
          source: part.source,
          amount: round6(part.amount),
        })),
      }));
    expect(rows).toEqual(
      c.expected.rows.map((row) => ({
        key: row.key,
        amount: row.amount,
        sourceAmounts: row.sourceAmounts.map((part) => ({
          source: part.source,
          amount: part.amount,
        })),
      })),
    );
    expect(computePackageWorkOrderDistribution(c.formData)).toEqual(c.expected.distribution);
  });
});

type AccrualCase = {
  name: string;
  kind: ContractDocumentPackageKind;
  formData: Record<string, unknown>;
  installerGrades: Record<string, string>;
  productMarkupPercent?: number;
  ceilingsCornerPrice?: number | null;
  expected: { installers: Record<string, { totalRub: number; lineCount: number }> };
};

const accrualFixture = loadParityFixture<{ cases: AccrualCase[] }>('installer-accrual');

describe('паритет с фронтендом: начислено мастерам (installer-accrual.json)', () => {
  it.each(accrualFixture.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const accrued = computeInstallerAccrual({
      kind: c.kind,
      formData: c.formData,
      productMarkupPercent: c.productMarkupPercent,
      ceilingsCornerPrice: c.ceilingsCornerPrice ?? null,
      installerGradeById: new Map<string, string>(Object.entries(c.installerGrades)),
    });
    const actual = Object.fromEntries(
      [...accrued.entries()].map(([id, v]) => [
        id,
        { totalRub: Math.round(v.total * 100) / 100, lineCount: v.lineCount },
      ]),
    );
    expect(actual).toEqual(c.expected.installers);
  });
});

type GradeCase = {
  name: string;
  form: {
    contract?: { date?: string };
    contractConcludedAt?: string;
    installerAttachedAt?: Record<string, string>;
  };
  sheetDates: Record<string, string>;
  installerId: string;
  periods: Array<{ dateFrom: string | null; dateTo: string | null; grade: string }>;
  probes: string[];
  expected: {
    anchor: { date: string; source: string };
    anchorGrade: string | null;
    on: Record<string, string | null>;
  };
};

const gradeFixture = loadParityFixture<{ cases: GradeCase[] }>('installer-grade');

const utcDate = (iso: string | null) => (iso == null ? null : new Date(`${iso}T00:00:00.000Z`));

describe('паритет с фронтендом: разряд мастера на дату (installer-grade.json)', () => {
  it.each(gradeFixture.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const resolver = new InstallerGradeResolver(
      c.periods.map((p, i) => ({
        installerId: c.installerId,
        grade: p.grade,
        dateFrom: utcDate(p.dateFrom),
        dateTo: utcDate(p.dateTo),
        id: String(i),
      })),
      new Map<string, string>(
        Object.entries(c.sheetDates).map(([installerId, date]) => [`${installerId}|pkg-1`, date]),
      ),
    );
    const anchor = resolver.anchorDateFor(c.form, c.installerId, 'pkg-1');
    expect(anchor).toEqual(c.expected.anchor);
    expect(resolver.gradeOn(c.installerId, anchor.date)).toBe(c.expected.anchorGrade);
    const on = Object.fromEntries(
      c.probes.map((probe) => [probe, resolver.gradeOn(c.installerId, probe)]),
    );
    expect(on).toEqual(c.expected.on);
  });
});
