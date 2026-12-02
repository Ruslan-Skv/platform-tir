import {
  installerForContract,
  installerGradeAnchor,
  installerGradeOn,
  parseContractDateIso,
  resolveInstallerGrade,
  upcomingInstallerGrade,
} from './index';

/** Мастер «a»: 5 разряд до 30.11.2026, с 01.12.2026 — 6 разряд. */
const PERIODS = [
  { id: 'p1', grade: '5 разряд', dateFrom: null, dateTo: '2026-11-30' },
  { id: 'p2', grade: '6 разряд', dateFrom: '2026-12-01', dateTo: null },
];
const installer = { id: 'a', grade: '6 разряд', gradePeriods: PERIODS };
const sheetDates = { a: '2026-11-20' };

describe('parseContractDateIso', () => {
  it('дд.мм.гггг, дд-мм-гггг и ISO → ГГГГ-ММ-ДД без сдвига пояса', () => {
    expect(parseContractDateIso('15.11.2026')).toBe('2026-11-15');
    expect(parseContractDateIso('15-11-2026')).toBe('2026-11-15');
    expect(parseContractDateIso('2026-11-15T10:00:00.000Z')).toBe('2026-11-15');
    expect(parseContractDateIso('2026-13-01')).toBeNull();
    expect(parseContractDateIso('не дата')).toBeNull();
    expect(parseContractDateIso(null)).toBeNull();
  });
});

describe('installerGradeOn', () => {
  it('разряд на дату: до смены — прежний, с даты смены — новый', () => {
    expect(installerGradeOn(PERIODS, '2026-11-30')).toBe('5 разряд');
    expect(installerGradeOn(PERIODS, '2026-12-01')).toBe('6 разряд');
  });

  it('до первого периода — первый; без истории — null', () => {
    const fromDecember = [{ id: 'p', grade: '6 разряд', dateFrom: '2026-12-01', dateTo: null }];
    expect(installerGradeOn(fromDecember, '2026-11-30')).toBe('6 разряд');
    expect(installerGradeOn([], '2026-12-01')).toBeNull();
    expect(installerGradeOn(undefined, '2026-12-01')).toBeNull();
  });
});

describe('installerGradeAnchor', () => {
  it('прикрепление → самая ранняя ведомость → дата договора', () => {
    const form = { contract: { date: '01.10.2026' }, installerAttachedAt: { a: '2026-12-05' } };
    expect(installerGradeAnchor(form, 'a', sheetDates)).toEqual({
      date: '2026-12-05',
      source: 'attached',
    });
    expect(installerGradeAnchor({ contract: { date: '01.10.2026' } }, 'a', sheetDates)).toEqual({
      date: '2026-11-20',
      source: 'sheet',
    });
    expect(installerGradeAnchor({ contract: { date: '01.10.2026' } }, 'a')).toEqual({
      date: '2026-10-01',
      source: 'contract',
    });
  });

  it('кривая дата прикрепления не учитывается', () => {
    const form = { contract: { date: '01.10.2026' }, installerAttachedAt: { a: '05.12.2026' } };
    expect(installerGradeAnchor(form, 'a', sheetDates).source).toBe('sheet');
  });
});

describe('resolveInstallerGrade', () => {
  it('прикреплён до смены разряда — прежний разряд, после — новый', () => {
    expect(
      resolveInstallerGrade({
        installer,
        form: { installerAttachedAt: { a: '2026-11-15' } },
      })
    ).toEqual({ grade: '5 разряд', source: 'attached', anchorDate: '2026-11-15' });
    expect(
      resolveInstallerGrade({
        installer,
        form: { installerAttachedAt: { a: '2026-12-05' } },
      })
    ).toEqual({ grade: '6 разряд', source: 'attached', anchorDate: '2026-12-05' });
  });

  it('переопределение для договора приоритетнее справочника', () => {
    expect(
      resolveInstallerGrade({
        installer,
        form: {
          installerAttachedAt: { a: '2026-12-05' },
          installerGradeOverrides: { a: '4 разряд' },
        },
      })
    ).toEqual({ grade: '4 разряд', source: 'override', anchorDate: '2026-12-05' });
  });

  it('без истории разряда и переопределения — null', () => {
    expect(
      resolveInstallerGrade({ installer: { id: 'b', gradePeriods: [] }, form: {} })
    ).toBeNull();
  });
});

describe('installerForContract', () => {
  it('мастеру в договоре подставляется разряд на дату прикрепления', () => {
    const inContract = installerForContract(
      installer,
      { installerAttachedAt: { a: '2026-11-15' } },
      sheetDates
    );
    expect(inContract.grade).toBe('5 разряд');
    expect(inContract.id).toBe('a');
    // Справочник не меняется
    expect(installer.grade).toBe('6 разряд');
  });

  it('без истории разряда мастер остаётся как есть', () => {
    const product = { id: 'w', grade: '—', gradePeriods: [] };
    expect(installerForContract(product, {})).toBe(product);
  });
});

describe('upcomingInstallerGrade', () => {
  it('будущее изменение разряда и его отсутствие', () => {
    const withFuture = [
      { id: 'p1', grade: '5 разряд', dateFrom: null, dateTo: '2026-12-14' },
      { id: 'p2', grade: '6 разряд', dateFrom: '2026-12-15', dateTo: null },
    ];
    expect(upcomingInstallerGrade(withFuture, '2026-12-01')?.grade).toBe('6 разряд');
    expect(upcomingInstallerGrade(withFuture, '2026-12-20')).toBeNull();
    expect(upcomingInstallerGrade([], '2026-12-01')).toBeNull();
  });
});
