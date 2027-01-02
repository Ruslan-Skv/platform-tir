import { loadParityFixture } from '../testing/parity-fixture';
import {
  type EffectivePeriod,
  findPeriodOn,
  periodsOverlap,
  sortPeriods,
  validateContinuousChain,
} from './effective-periods.helper';

/**
 * Паритет периодов действия с фронтендом (shared/lib/effective-periods) на общей фикстуре:
 * границы включительны, null — без границы; даты здесь — UTC-полночь, на фронте — строки ISO.
 */

type Case = {
  name: string;
  periods: Array<{ id: string; dateFrom: string | null; dateTo: string | null }>;
  probes: string[];
  expected: {
    on: Record<string, string | null>;
    sortedIds: string[];
    overlaps: Array<[string, string]>;
    chainValid: boolean;
  };
};

const fixture = loadParityFixture<{ cases: Case[] }>('effective-periods');

const utcDate = (iso: string | null) => (iso == null ? null : new Date(`${iso}T00:00:00.000Z`));

function toPeriods(c: Case): Array<EffectivePeriod & { id: string }> {
  return c.periods.map((p) => ({
    id: p.id,
    dateFrom: utcDate(p.dateFrom),
    dateTo: utcDate(p.dateTo),
  }));
}

describe('паритет с фронтендом: периоды действия (effective-periods.json)', () => {
  it.each(fixture.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const periods = toPeriods(c);
    const on = Object.fromEntries(
      c.probes.map((probe) => [
        probe,
        findPeriodOn(periods, new Date(`${probe}T00:00:00.000Z`))?.id ?? null,
      ]),
    );
    expect(on).toEqual(c.expected.on);
    expect(sortPeriods(periods).map((p) => p.id)).toEqual(c.expected.sortedIds);

    const sorted = sortPeriods(periods);
    const overlaps: Array<[string, string]> = [];
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        if (periodsOverlap(sorted[i]!, sorted[j]!)) overlaps.push([sorted[i]!.id, sorted[j]!.id]);
      }
    }
    expect(overlaps).toEqual(c.expected.overlaps);
    expect(validateContinuousChain(periods) === null).toBe(c.expected.chainValid);
  });
});
