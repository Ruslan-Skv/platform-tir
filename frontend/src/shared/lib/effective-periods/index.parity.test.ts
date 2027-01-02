import { loadParityFixture } from '@/shared/lib/parity/loadParityFixture';

import {
  type EffectivePeriod,
  findPeriodOn,
  periodsOverlap,
  sortPeriods,
  validateContinuousChain,
} from './index';

/**
 * Паритет периодов действия с бэкендом (`common/utils/effective-periods.helper.ts`)
 * на общей фикстуре `parity-fixtures/effective-periods.json`.
 */

type Case = {
  name: string;
  periods: Array<EffectivePeriod & { id: string }>;
  probes: string[];
  expected: {
    on: Record<string, string | null>;
    sortedIds: string[];
    overlaps: Array<[string, string]>;
    chainValid: boolean;
  };
};

describe('паритет с бэкендом: периоды действия (effective-periods.json)', () => {
  const fixture = loadParityFixture<{ cases: Case[] }>('effective-periods');

  it.each(fixture.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const on = Object.fromEntries(
      c.probes.map((probe) => [probe, findPeriodOn(c.periods, probe)?.id ?? null])
    );
    expect(on).toEqual(c.expected.on);
    const sorted = sortPeriods(c.periods);
    expect(sorted.map((p) => p.id)).toEqual(c.expected.sortedIds);

    const overlaps: Array<[string, string]> = [];
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        if (periodsOverlap(sorted[i]!, sorted[j]!)) overlaps.push([sorted[i]!.id, sorted[j]!.id]);
      }
    }
    expect(overlaps).toEqual(c.expected.overlaps);
    expect(validateContinuousChain(c.periods) === null).toBe(c.expected.chainValid);
  });
});
