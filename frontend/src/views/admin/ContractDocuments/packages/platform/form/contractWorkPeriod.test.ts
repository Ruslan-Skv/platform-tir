import {
  addWorkingDaysExcludingWeekends,
  computeContractDeadlineFromWorkPeriodStart,
  formatContractCalendarDateIso,
  resolvePackageWorkPeriodForForm,
} from './contractWorkPeriod';

describe('resolvePackageWorkPeriodForForm', () => {
  it('draft: replaces a legacy default with the current setting', () => {
    expect(resolvePackageWorkPeriodForForm('60', 75, 'REPAIR')).toEqual({
      value: '75',
      autofill: true,
    });
    expect(resolvePackageWorkPeriodForForm('60', 120, 'WINDOWS')).toEqual({
      value: '120',
      autofill: true,
    });
  });

  it('draft: keeps a period that is not a legacy default', () => {
    expect(resolvePackageWorkPeriodForForm('45', 75, 'REPAIR')).toEqual({
      value: '45',
      autofill: false,
    });
  });

  it('signed: keeps the stored period even when it equals a legacy default', () => {
    expect(resolvePackageWorkPeriodForForm('60', 75, 'REPAIR', false, true)).toEqual({
      value: '60',
      autofill: false,
    });
    expect(resolvePackageWorkPeriodForForm('90', 120, 'WINDOWS', false, true)).toEqual({
      value: '90',
      autofill: false,
    });
  });

  it('signed without a stored period: the default is proposed for display only', () => {
    expect(resolvePackageWorkPeriodForForm('', 75, 'REPAIR', false, true)).toEqual({
      value: '75',
      autofill: true,
    });
    expect(resolvePackageWorkPeriodForForm('abc', 75, 'REPAIR', false, true)).toEqual({
      value: '75',
      autofill: true,
    });
  });

  it('a manual period is kept for drafts and signed contracts alike', () => {
    expect(resolvePackageWorkPeriodForForm('30', 75, 'REPAIR', true, true)).toEqual({
      value: '30',
      autofill: false,
    });
    expect(resolvePackageWorkPeriodForForm('30', 75, 'REPAIR', true)).toEqual({
      value: '30',
      autofill: false,
    });
  });
});

describe('addWorkingDaysExcludingWeekends', () => {
  it('counts only Mon–Fri, start on working day is day 1', () => {
    const end = addWorkingDaysExcludingWeekends('2026-06-03', 5);
    expect(end).not.toBeNull();
    expect(formatContractCalendarDateIso(end!)).toBe('2026-06-09');
  });

  it('skips weekend when start falls on Saturday', () => {
    const end = addWorkingDaysExcludingWeekends('2026-06-06', 1);
    expect(formatContractCalendarDateIso(end!)).toBe('2026-06-08');
  });
});

describe('computeContractDeadlineFromWorkPeriodStart', () => {
  it('combines prepayment date and work period days', () => {
    const r = computeContractDeadlineFromWorkPeriodStart('2026-06-03', '50');
    expect(r?.workingDays).toBe(50);
    expect(r?.iso).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(r?.labelRu).toBeTruthy();
  });
});
