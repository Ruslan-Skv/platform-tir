import { moscowTodayIso } from '../../common/utils/effective-periods.helper';
import {
  InstallerGradeResolver,
  contractGradeAnchorIso,
  installerAttachedOnIso,
  sheetDatesByInstaller,
} from './installer-grade-resolver';

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe('sheetDatesByInstaller', () => {
  it('по одному договору: id мастера → дата; другие договоры не попадают', () => {
    const dates = new Map([
      ['a|pkg-1', '2026-11-20'],
      ['b|pkg-1', '2026-12-05'],
      ['a|pkg-2', '2026-12-01'],
    ]);
    expect(sheetDatesByInstaller(dates, 'pkg-1')).toEqual({
      a: '2026-11-20',
      b: '2026-12-05',
    });
    expect(sheetDatesByInstaller(dates, 'pkg-9')).toEqual({});
  });
});

/** Мастер «a»: 5 разряд до 30.11.2026, с 01.12.2026 — 6 разряд; мастер «b» — без изменений. */
const resolver = new InstallerGradeResolver([
  { installerId: 'a', grade: '5 разряд', dateFrom: null, dateTo: day('2026-11-30') },
  { installerId: 'a', grade: '6 разряд', dateFrom: day('2026-12-01'), dateTo: null },
  { installerId: 'b', grade: '4 разряд', dateFrom: null, dateTo: null },
]);

describe('contractGradeAnchorIso', () => {
  it('дата договора: дд.мм.гггг и ISO', () => {
    expect(contractGradeAnchorIso({ contract: { date: '15.11.2026' } })).toBe('2026-11-15');
    expect(contractGradeAnchorIso({ contract: { date: '2026-11-15' } })).toBe('2026-11-15');
    expect(contractGradeAnchorIso({ contract: { date: '2026-11-15T10:00:00.000Z' } })).toBe(
      '2026-11-15',
    );
  });

  it('без даты договора — дата подписания; иначе сегодня', () => {
    expect(contractGradeAnchorIso({ contractConcludedAt: '2026-11-20T08:00:00.000Z' })).toBe(
      '2026-11-20',
    );
    expect(contractGradeAnchorIso({ contract: { date: 'не дата' } })).toBe(moscowTodayIso());
    expect(contractGradeAnchorIso(null)).toBe(moscowTodayIso());
  });
});

describe('installerAttachedOnIso', () => {
  it('записанная дата прикрепления; кривая или отсутствующая — null', () => {
    const formData = { installerAttachedAt: { a: '2026-12-05', bad: '05.12.2026' } };
    expect(installerAttachedOnIso(formData, 'a')).toBe('2026-12-05');
    expect(installerAttachedOnIso(formData, 'bad')).toBeNull();
    expect(installerAttachedOnIso(formData, 'unknown')).toBeNull();
    expect(installerAttachedOnIso(null, 'a')).toBeNull();
  });
});

describe('InstallerGradeResolver', () => {
  it('разряд на дату: до смены — прежний, с даты смены — новый', () => {
    expect(resolver.gradeOn('a', '2026-11-30')).toBe('5 разряд');
    expect(resolver.gradeOn('a', '2026-12-01')).toBe('6 разряд');
    expect(resolver.gradeOn('b', '2020-01-01')).toBe('4 разряд');
  });

  it('непрерывная шкала: до первого периода — первый, у мастера без периодов — null', () => {
    const fromDecember = new InstallerGradeResolver([
      { installerId: 'c', grade: '6 разряд', dateFrom: day('2026-12-01'), dateTo: null },
    ]);
    expect(fromDecember.gradeOn('c', '2026-11-30')).toBe('6 разряд');
    expect(resolver.gradeOn('unknown', '2026-12-01')).toBeNull();
  });

  it('дата разряда: прикрепление → самая ранняя ведомость мастера по договору → дата договора', () => {
    // По договору pkg-1 мастеру «a» создавали ведомости 20.11 и 05.12 — берётся ранняя.
    const withSheets = new InstallerGradeResolver(
      [
        { installerId: 'a', grade: '5 разряд', dateFrom: null, dateTo: day('2026-11-30') },
        { installerId: 'a', grade: '6 разряд', dateFrom: day('2026-12-01'), dateTo: null },
      ],
      new Map([
        ['a|pkg-1', '2026-11-20'],
        ['a|pkg-2', '2026-12-05'],
      ]),
    );
    const formData = { contract: { date: '01.10.2026' } };

    // Прикреплён 05.12 — ведомости не важны: разряд на дату прикрепления
    expect(
      withSheets.anchorDateFor(
        { ...formData, installerAttachedAt: { a: '2026-12-05' } },
        'a',
        'pkg-1',
      ),
    ).toEqual({ date: '2026-12-05', source: 'attached' });
    // Дата прикрепления не записана (старое назначение): ведомость pkg-1 — 20.11, pkg-2 — 05.12
    expect(withSheets.anchorDateFor(formData, 'a', 'pkg-1')).toEqual({
      date: '2026-11-20',
      source: 'sheet',
    });
    expect(withSheets.anchorDateFor(formData, 'a', 'pkg-2')).toEqual({
      date: '2026-12-05',
      source: 'sheet',
    });
    // Нет ни прикрепления, ни ведомости — дата договора
    expect(withSheets.anchorDateFor(formData, 'a', 'pkg-3')).toEqual({
      date: '2026-10-01',
      source: 'contract',
    });
  });

  it('заказ-наряд договора: разряд на дату прикрепления, смена разряда не пересчитывает прежних', () => {
    const withSheets = new InstallerGradeResolver(
      [
        { installerId: 'a', grade: '5 разряд', dateFrom: null, dateTo: day('2026-11-30') },
        { installerId: 'a', grade: '6 разряд', dateFrom: day('2026-12-01'), dateTo: null },
      ],
      new Map([['a|old', '2026-11-10']]),
    );
    // Прикреплён в ноябре (до смены разряда) — прежний разряд
    expect(
      withSheets
        .gradesForContract(
          { contract: { date: '2026-12-10' }, installerAttachedAt: { a: '2026-11-15' } },
          'pkg',
        )
        .get('a'),
    ).toBe('5 разряд');
    // Прикреплён после смены — новый разряд
    expect(
      withSheets
        .gradesForContract(
          { contract: { date: '2026-10-01' }, installerAttachedAt: { a: '2026-12-05' } },
          'pkg',
        )
        .get('a'),
    ).toBe('6 разряд');
    // Старое назначение без даты прикрепления: по ведомости 10.11 — прежний разряд
    expect(withSheets.gradesForContract({ contract: { date: '2026-12-10' } }, 'old').get('a')).toBe(
      '5 разряд',
    );
  });
});
