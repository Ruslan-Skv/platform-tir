import {
  type EffectivePeriod,
  addDaysUtc,
  findPeriodOn,
  findPeriodsOverlap,
  periodsOverlap,
  sortPeriods,
  validateContinuousChain,
} from './effective-periods.helper';

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

const period = (
  dateFrom: string | null,
  dateTo: string | null,
  tag = '',
): EffectivePeriod & {
  tag: string;
} => ({ dateFrom: dateFrom ? day(dateFrom) : null, dateTo: dateTo ? day(dateTo) : null, tag });

describe('findPeriodOn', () => {
  const periods = [period('2026-12-01', '2026-12-15', 'a'), period('2026-12-20', null, 'b')];

  it('берёт период, накрывающий дату, включая обе границы', () => {
    expect(findPeriodOn(periods, day('2026-12-01'))?.tag).toBe('a');
    expect(findPeriodOn(periods, day('2026-12-15'))?.tag).toBe('a');
    expect(findPeriodOn(periods, day('2026-12-20'))?.tag).toBe('b');
    expect(findPeriodOn(periods, day('2027-03-10'))?.tag).toBe('b');
  });

  it('вне периодов и без списка периода нет', () => {
    expect(findPeriodOn(periods, day('2026-12-16'))).toBeNull();
    expect(findPeriodOn(undefined, day('2026-12-01'))).toBeNull();
  });

  it('период без даты начала действует на любые прошлые даты', () => {
    const legacy = [period(null, '2026-11-30', 'legacy')];
    expect(findPeriodOn(legacy, day('2020-01-01'))?.tag).toBe('legacy');
    expect(findPeriodOn(legacy, day('2026-12-01'))).toBeNull();
  });
});

describe('addDaysUtc', () => {
  it('переходит через границы месяца и года', () => {
    expect(addDaysUtc(day('2026-12-01'), -1).toISOString().slice(0, 10)).toBe('2026-11-30');
    expect(addDaysUtc(day('2026-12-31'), 1).toISOString().slice(0, 10)).toBe('2027-01-01');
  });
});

describe('findPeriodsOverlap', () => {
  it('соседние периоды не пересекаются', () => {
    expect(
      findPeriodsOverlap([
        period('2026-12-01', '2026-12-14', 'a'),
        period('2026-12-15', null, 'b'),
      ]),
    ).toBeNull();
  });

  it('периоды с общим днём пересекаются', () => {
    const overlap = findPeriodsOverlap([
      period('2026-12-01', '2026-12-15', 'a'),
      period('2026-12-15', null, 'b'),
    ]);
    expect(overlap?.map((p) => p.tag)).toEqual(['a', 'b']);
  });

  it('два бессрочных периода пересекаются, пустой список — нет', () => {
    expect(
      findPeriodsOverlap([period('2026-12-01', null, 'a'), period('2026-12-20', null, 'b')]),
    ).not.toBeNull();
    expect(findPeriodsOverlap([])).toBeNull();
  });

  it('период без даты начала пересекается с начавшимся до его конца', () => {
    expect(
      findPeriodsOverlap([period('2026-12-01', null, 'a'), period(null, '2026-12-05', 'b')]),
    ).not.toBeNull();
    expect(
      findPeriodsOverlap([period(null, '2026-11-30', 'legacy'), period('2026-12-01', null, 'a')]),
    ).toBeNull();
  });
});

describe('sortPeriods', () => {
  it('ставит «с начала учёта» первым и сортирует по дате начала', () => {
    const sorted = sortPeriods([
      period('2026-12-12', null, 'c'),
      period(null, '2026-11-30', 'a'),
      period('2026-12-01', '2026-12-10', 'b'),
    ]);
    expect(sorted.map((p) => p.tag)).toEqual(['a', 'b', 'c']);
  });
});

describe('validateContinuousChain', () => {
  it('принимает непрерывную шкалу с открытым концом', () => {
    expect(
      validateContinuousChain([period('2026-12-15', null, 'b'), period(null, '2026-12-14', 'a')]),
    ).toBeNull();
    expect(validateContinuousChain([period(null, null, 'legacy')])).toBeNull();
    expect(validateContinuousChain([period('2026-01-01', null, 'new')])).toBeNull();
  });

  it('отклоняет пустой список и закрытый конец', () => {
    expect(validateContinuousChain([])).toContain('хотя бы один');
    expect(validateContinuousChain([period(null, '2026-12-31', 'a')])).toContain('бессрочным');
  });

  it('отклоняет разрыв и пересечение между соседними периодами', () => {
    expect(
      validateContinuousChain([period(null, '2026-12-14', 'a'), period('2026-12-16', null, 'b')]),
    ).toContain('разрыв');
    expect(
      validateContinuousChain([period(null, '2026-12-14', 'a'), period('2026-12-10', null, 'b')]),
    ).toContain('пересекаются');
  });

  it('отклоняет бессрочный период не последним и два периода без начала', () => {
    expect(
      validateContinuousChain([period(null, null, 'a'), period('2026-12-10', null, 'b')]),
    ).toContain('не может быть последним');
    expect(
      validateContinuousChain([period(null, '2026-12-09', 'a'), period(null, null, 'b')]),
    ).toContain('без даты начала');
  });
});

describe('periodsOverlap', () => {
  it('соседние периоды не пересекаются, с общим днём — пересекаются', () => {
    expect(
      periodsOverlap(period('2026-12-01', '2026-12-10', ''), period('2026-12-11', null, '')),
    ).toBe(false);
    expect(
      periodsOverlap(period('2026-12-01', '2026-12-10', ''), period('2026-12-10', null, '')),
    ).toBe(true);
  });
});
