import { BadRequestException } from '@nestjs/common';

import {
  type ContractActReplacementGrants,
  assertContractActDateIsNotFuture,
  isContractActAttached,
  readContractActReplacementGrants,
  withReplacedContractAct,
  withUnlockedContractActs,
  withoutContractActs,
} from './act-replacement';

const GRANT = { grantedById: 'admin-1', grantedAt: '2026-12-22T10:00:00.000Z' };

const FORM = {
  contractConcludedAt: '2026-11-01T10:00:00.000Z',
  repairWorkStartActSignedAt: '2026-11-10',
  repairWorkStartActPhotoUrl: '/uploads/contract-document-packages/work-start-acts/wrong.jpg',
  repairContractCloseActSignedAt: '2026-12-01',
  repairContractCloseActPhotoUrl:
    '/uploads/contract-document-packages/contract-close-acts/wrong.jpg',
  repairContractClosed: true,
  _remoteSigning: { sessionId: 's-contract', status: 'SIGNED' },
};

describe('act-replacement — разрешения на замену актов', () => {
  it('читает открытые разрешения из колонки пакета', () => {
    expect(readContractActReplacementGrants({ workStart: GRANT, contractClose: GRANT })).toEqual({
      workStart: GRANT,
      contractClose: GRANT,
    });
  });

  it('пустая и битая колонка читается как «разрешений нет»', () => {
    expect(readContractActReplacementGrants(null)).toEqual({});
    expect(readContractActReplacementGrants('nope')).toEqual({});
    expect(readContractActReplacementGrants({ workStart: 'nope' })).toEqual({});
  });

  it('дописывает отсутствующие поля разрешения нейтральными значениями', () => {
    expect(readContractActReplacementGrants({ contractClose: { grantedAt: 42 } })).toEqual({
      contractClose: { grantedById: null, grantedAt: '' },
    });
  });

  it('открытие добавляет разрешения, не перезаписывая уже открытые (кто и когда открыл)', () => {
    const existing: ContractActReplacementGrants = {
      workStart: { grantedById: 'admin-0', grantedAt: '2026-12-20T09:00:00.000Z' },
    };

    const next = withUnlockedContractActs(existing, ['workStart', 'contractClose'], GRANT);

    expect(next).toEqual({
      workStart: { grantedById: 'admin-0', grantedAt: '2026-12-20T09:00:00.000Z' },
      contractClose: GRANT,
    });
    // Исходный объект не мутирует.
    expect(existing).toEqual({
      workStart: { grantedById: 'admin-0', grantedAt: '2026-12-20T09:00:00.000Z' },
    });
  });

  it('закрытие снимает только указанные разрешения', () => {
    const grants = withUnlockedContractActs({}, ['workStart', 'contractClose'], GRANT);

    expect(withoutContractActs(grants, ['workStart'])).toEqual({ contractClose: GRANT });
    expect(withoutContractActs(grants, ['workStart', 'contractClose'])).toEqual({});
  });
});

describe('act-replacement — акт в formData', () => {
  it('акт считается прикреплённым, только когда есть его фото', () => {
    expect(isContractActAttached(FORM, 'workStart')).toBe(true);
    expect(isContractActAttached(FORM, 'contractClose')).toBe(true);
    expect(isContractActAttached({ repairWorkStartActSignedAt: '2026-11-10' }, 'workStart')).toBe(
      false,
    );
    expect(isContractActAttached({ repairContractCloseActPhotoUrl: '   ' }, 'contractClose')).toBe(
      false,
    );
    expect(isContractActAttached(null, 'contractClose')).toBe(false);
  });

  it('замена подставляет новую дату и файл акта, не трогая остальные поля', () => {
    const result = withReplacedContractAct(FORM, 'workStart', {
      signedAt: '2026-11-12',
      photoUrl: '/uploads/contract-document-packages/work-start-acts/right.jpg',
    });

    expect(result).toEqual({
      ...FORM,
      repairWorkStartActSignedAt: '2026-11-12',
      repairWorkStartActPhotoUrl: '/uploads/contract-document-packages/work-start-acts/right.jpg',
    });
  });

  it('замена акта сдачи-приёмки сохраняет отметку закрытия договора', () => {
    const result = withReplacedContractAct(FORM, 'contractClose', {
      signedAt: '2026-12-05',
      photoUrl: '/uploads/contract-document-packages/contract-close-acts/right.jpg',
    });

    expect(result).toMatchObject({
      repairContractCloseActSignedAt: '2026-12-05',
      repairContractCloseActPhotoUrl:
        '/uploads/contract-document-packages/contract-close-acts/right.jpg',
      repairContractClosed: true,
    });
    // Акт начала работ не затронут.
    expect(result.repairWorkStartActPhotoUrl).toBe(FORM.repairWorkStartActPhotoUrl);
  });

  it('исходная formData не мутирует; пустая форма читается как объект', () => {
    const before = JSON.stringify(FORM);
    withReplacedContractAct(FORM, 'contractClose', { signedAt: '2026-12-05', photoUrl: '/r.jpg' });
    expect(JSON.stringify(FORM)).toBe(before);

    expect(
      withReplacedContractAct(undefined, 'contractClose', {
        signedAt: '2026-12-05',
        photoUrl: '/r.jpg',
      }),
    ).toEqual({
      repairContractCloseActSignedAt: '2026-12-05',
      repairContractCloseActPhotoUrl: '/r.jpg',
    });
  });
});

describe('act-replacement — дата акта', () => {
  it('принимает сегодняшний и прошедший день', () => {
    expect(() => assertContractActDateIsNotFuture('2026-12-22', '2026-12-22')).not.toThrow();
    expect(() => assertContractActDateIsNotFuture(' 2026-11-30 ', '2026-12-22')).not.toThrow();
  });

  it('отклоняет дату из будущего', () => {
    expect(() => assertContractActDateIsNotFuture('2026-12-23', '2026-12-22')).toThrow(
      'Дата акта не может быть в будущем',
    );
  });

  it('отклоняет несуществующий календарный день и другой формат', () => {
    for (const raw of ['2026-02-30', '2026-13-01', '2026-00-10', '22.12.2026', '', 'abc']) {
      expect(() => assertContractActDateIsNotFuture(raw, '2026-12-22')).toThrow(
        BadRequestException,
      );
    }
  });
});
