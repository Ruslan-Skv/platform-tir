import { loadParityFixture } from '@/shared/lib/parity/loadParityFixture';

import {
  type InstallerGradePeriod,
  contractGradeAnchorIso,
  installerGradeAnchor,
  installerGradeOn,
} from './index';

/**
 * Паритет разрядов мастеров с бэкендом (`installer-settlements/installer-grade-resolver.ts`)
 * на общей фикстуре `parity-fixtures/installer-grade.json`.
 */

type Case = {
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

describe('паритет с бэкендом: разряд мастера на дату (installer-grade.json)', () => {
  const fixture = loadParityFixture<{ cases: Case[] }>('installer-grade');

  it.each(fixture.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const periods: InstallerGradePeriod[] = c.periods.map((p, i) => ({ ...p, id: String(i) }));
    const anchor = installerGradeAnchor(c.form, c.installerId, c.sheetDates);
    expect(anchor).toEqual(c.expected.anchor);
    expect(installerGradeOn(periods, anchor.date)).toBe(c.expected.anchorGrade);
    const on = Object.fromEntries(
      c.probes.map((probe) => [probe, installerGradeOn(periods, probe)])
    );
    expect(on).toEqual(c.expected.on);
  });

  it('запасная дата — дата договора в ISO', () => {
    expect(contractGradeAnchorIso({ contract: { date: '2026-05-06' } })).toBe('2026-05-06');
    expect(
      contractGradeAnchorIso({
        contract: { date: 'не дата' },
        contractConcludedAt: '2026-05-07T00:00:00.000Z',
      })
    ).toBe('2026-05-07');
  });
});
