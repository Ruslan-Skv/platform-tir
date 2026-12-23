/** Замена ошибочно прикреплённых актов: названия, даты, разрешения и список актов (см. actReplacement.ts). */
import {
  isPackageActSignedByEp,
  packageActDateInputValue,
  packageActGenitiveTitle,
  packageActReplacementGrants,
  packageActReplacementState,
  packageActShortTitle,
  packageActTitle,
  packageActTodayInputValue,
  packageAttachedActPhotos,
} from './actReplacement';

const ATTACHED = {
  packageKind: 'REPAIR' as const,
  repairWorkStartActSignedAt: '2026-11-10',
  repairWorkStartActPhotoUrl: '/uploads/contract-document-packages/work-start-acts/wrong.jpg',
  repairContractCloseActSignedAt: '2026-12-01',
  repairContractCloseActPhotoUrl:
    '/uploads/contract-document-packages/contract-close-acts/wrong.jpg',
};

const publicUploadUrl = (path: string) => `https://api.test${path}`;

const GRANT = { grantedById: 'admin-1', grantedAt: '2026-12-22T10:00:00.000Z' };

describe('actReplacement — названия актов', () => {
  it('«Ремонт»: акт начала работ и акт сдачи-приёмки с уточнением', () => {
    expect(packageActTitle('workStart', 'REPAIR')).toBe('Акт начала работ');
    expect(packageActTitle('contractClose', 'REPAIR')).toBe(
      'Акт сдачи-приёмки (закрытие договора)'
    );
    expect(packageActShortTitle('contractClose', 'REPAIR')).toBe('Акт сдачи-приёмки');
    expect(packageActGenitiveTitle('workStart', 'REPAIR')).toBe('акта начала работ');
    expect(packageActGenitiveTitle('contractClose', 'REPAIR')).toBe('акта сдачи-приёмки');
  });

  it('товарные направления: акт приёмки-передачи', () => {
    expect(packageActTitle('contractClose', 'WINDOWS')).toBe('Акт приёмки-передачи');
    expect(packageActShortTitle('contractClose', 'CEILINGS')).toBe('Акт приёмки-передачи');
    expect(packageActGenitiveTitle('contractClose', 'DOORS')).toBe('акта приёмки-передачи');
    expect(packageActTitle('workStart', 'WINDOWS')).toBe('Акт начала работ');
  });
});

describe('actReplacement — дата акта', () => {
  it('приводит дату формы к значению поля date', () => {
    expect(packageActDateInputValue('2026-11-10')).toBe('2026-11-10');
    expect(packageActDateInputValue('2026-11-10T10:00:00.000Z')).toBe('2026-11-10');
    expect(packageActDateInputValue('10.11.2026')).toBe('2026-11-10');
    expect(packageActDateInputValue(' 2026-11-10 ')).toBe('2026-11-10');
  });

  it('нераспознанная дата оставляет поле пустым', () => {
    expect(packageActDateInputValue('')).toBe('');
    expect(packageActDateInputValue(undefined)).toBe('');
    expect(packageActDateInputValue('вчера')).toBe('');
    expect(packageActDateInputValue('2026-02-30')).toBe('');
  });

  it('сегодня — для границы «не позже сегодняшнего» у поля даты', () => {
    expect(packageActTodayInputValue(new Date(2026, 11, 22))).toBe('2026-12-22');
    expect(packageActTodayInputValue(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});

describe('actReplacement — разрешения на замену', () => {
  it('акт, подписанный по ЭП (PDF), узнать можно по файлу', () => {
    expect(isPackageActSignedByEp('/uploads/signing/act.PDF')).toBe(true);
    expect(isPackageActSignedByEp('/uploads/signing/act.pdf?v=1')).toBe(true);
    expect(isPackageActSignedByEp('/uploads/work-start-acts/act.jpg')).toBe(false);
  });

  it('разрешения читаются из ответа сервера; мусор и пустая колонка — «разрешений нет»', () => {
    expect(packageActReplacementGrants(null)).toEqual({});
    expect(packageActReplacementGrants('nope')).toEqual({});
    expect(packageActReplacementGrants({ workStart: 'nope' })).toEqual({});
    expect(packageActReplacementGrants({ workStart: GRANT, contractClose: GRANT })).toEqual({
      workStart: GRANT,
      contractClose: GRANT,
    });
  });

  it('состояние акта: подписан по ЭП → locked, иначе по наличию разрешения', () => {
    const act = { kind: 'workStart' as const, src: '/uploads/acts/wrong.jpg' };
    expect(packageActReplacementState(act, {})).toBe('unlockable');
    expect(packageActReplacementState(act, { workStart: GRANT })).toBe('replaceable');
    // Разрешение не даёт менять файл, принадлежащий подписи ЭП.
    expect(
      packageActReplacementState({ ...act, src: '/uploads/acts/signed.pdf' }, { workStart: GRANT })
    ).toBe('locked');
  });
});

describe('actReplacement — прикреплённые акты', () => {
  it('собирает акты в порядке этапов с видом, названием, датой и файлом', () => {
    const items = packageAttachedActPhotos(ATTACHED, publicUploadUrl);

    expect(items.map((it) => it.kind)).toEqual(['workStart', 'contractClose']);
    expect(items[0]).toEqual({
      kind: 'workStart',
      title: 'Акт начала работ',
      dateLabel: '10.11.2026',
      dateInput: '2026-11-10',
      src: 'https://api.test/uploads/contract-document-packages/work-start-acts/wrong.jpg',
    });
    expect(items[1].title).toBe('Акт сдачи-приёмки (закрытие договора)');
    expect(items[1].dateInput).toBe('2026-12-01');
  });

  it('без файла акт не показывается; товарное направление — «Акт приёмки-передачи»', () => {
    const items = packageAttachedActPhotos(
      {
        ...ATTACHED,
        packageKind: 'WINDOWS',
        repairWorkStartActPhotoUrl: '   ',
      },
      publicUploadUrl
    );

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: 'contractClose', title: 'Акт приёмки-передачи' });
  });
});
