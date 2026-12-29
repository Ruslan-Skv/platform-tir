import { ContractDocumentPackageStatus, Prisma } from '@prisma/client';

import { ContractDocumentPackageCrudService } from './contract-document-package-crud.service';

const PACKAGE_ID = 'cmwxk0hqp00igh8dgv891jm3c';

/** Договор «в работе»: предоплата проведена, номер в пакете ещё прежний. */
const pkg = {
  id: PACKAGE_ID,
  kind: 'REPAIR',
  title: null,
  status: 'IN_PROGRESS',
  deletedAt: null,
  responsibleManagerId: null,
  formData: {
    contract: { number: '37455р-7' },
    customer: { type: 'PERSON', fullName: 'Соловьёва Вера Васильевна' },
  },
};

function makeService(row: typeof pkg = pkg) {
  const prisma = {
    contractDocumentPackage: {
      findUnique: jest.fn().mockResolvedValue(row),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        ...row,
        ...data,
      })),
    },
  };
  const moneyMovements = { refreshFromPackage: jest.fn().mockResolvedValue(1) };
  const service = new ContractDocumentPackageCrudService(
    prisma as never,
    {} as never,
    {} as never,
    {
      refreshProjectsSnapshotFromPackage: jest.fn().mockResolvedValue(0),
      syncProjectStatusFromPackage: jest.fn().mockResolvedValue({ changed: false }),
      ensureFromConcludedRepairPackage: jest.fn().mockResolvedValue(undefined),
    } as never,
    {
      syncNumberAssignmentsForPackage: jest.fn().mockResolvedValue(undefined),
      // Подписание: номера заключённого договора не меняются — форма возвращается как есть.
      finalizeFormDataNumbersOnConclude: jest.fn(
        async (_kind: unknown, formData: unknown) => formData,
      ),
    } as never,
    { onConcluded: jest.fn() } as never,
    { cancelActiveSessionsOnManualConclusion: jest.fn().mockResolvedValue(undefined) } as never,
    { syncPackageSafe: jest.fn().mockResolvedValue(undefined) } as never,
    moneyMovements as never,
  );
  return { service, prisma, moneyMovements };
}

describe('ContractDocumentPackageCrudService.update — снимок реквизитов договора в журнале ДП', () => {
  it('после сохранения formData обновляет снимок (номер, заказчик) в записях ДП по оплатам пакета', async () => {
    const { service, moneyMovements } = makeService();

    await service.update(PACKAGE_ID, {
      formData: { ...pkg.formData, contract: { number: '3741р-7' } },
    });

    expect(moneyMovements.refreshFromPackage).toHaveBeenCalledTimes(1);
    expect(moneyMovements.refreshFromPackage).toHaveBeenCalledWith(PACKAGE_ID);
  });

  it('сохранение без formData (только заголовок/статус) снимок не трогает', async () => {
    const { service, moneyMovements } = makeService();

    await service.update(PACKAGE_ID, { title: 'Ванна и туалет' });

    expect(moneyMovements.refreshFromPackage).not.toHaveBeenCalled();
  });

  it('extraData (разрешение на замену акта) уходит тем же UPDATE, что и formData', async () => {
    const { service, prisma } = makeService();

    await service.update(PACKAGE_ID, { formData: pkg.formData }, 'manager-1', 'MANAGER', {
      actReplacementGrants: Prisma.DbNull,
    });

    const updateCalls = prisma.contractDocumentPackage.update.mock.calls;
    expect(updateCalls).toHaveLength(1);
    expect(updateCalls[0][0].data).toMatchObject({
      formData: pkg.formData,
      actReplacementGrants: Prisma.DbNull,
    });
  });

  it('без extraData колонка разрешений в UPDATE не упоминается', async () => {
    const { service, prisma } = makeService();

    await service.update(PACKAGE_ID, { title: 'Ванна и туалет' });

    const updateCalls = prisma.contractDocumentPackage.update.mock.calls;
    expect(updateCalls).toHaveLength(1);
    expect(updateCalls[0][0].data).not.toHaveProperty('actReplacementGrants');
  });
});

describe('ContractDocumentPackageCrudService.update — подписание только сегодняшней датой', () => {
  /** Договор «в работе» после отмены подписания: в поле осталась прежняя дата заключения. */
  const revertedRow = {
    ...pkg,
    kind: 'CEILINGS',
    formData: { ...pkg.formData, contract: { number: '3742п-11', date: '25.12.2026' } },
  };
  const concludeDto = {
    status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
    formData: { ...revertedRow.formData, contractConcludedAt: '2026-12-25T08:15:39.999Z' },
  };

  it('обычное подписание прежней датой отклоняется', async () => {
    const { service, prisma } = makeService(revertedRow as never);

    await expect(service.update(PACKAGE_ID, concludeDto, 'admin-1', 'SUPER_ADMIN')).rejects.toThrow(
      'нельзя подписать задней датой',
    );
    expect(prisma.contractDocumentPackage.update).not.toHaveBeenCalled();
  });

  it('skipSigningDateRule (повторное подписание) пропускает правило и подписывает договор', async () => {
    const { service, prisma } = makeService(revertedRow as never);

    await service.update(PACKAGE_ID, concludeDto, 'admin-1', 'SUPER_ADMIN', undefined, {
      skipSigningDateRule: true,
    });

    expect(prisma.contractDocumentPackage.update).toHaveBeenCalledTimes(1);
    expect(prisma.contractDocumentPackage.update.mock.calls[0]![0].data).toMatchObject({
      status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
    });
  });
});

describe('ContractDocumentPackageCrudService.findTrash — поиск в корзине', () => {
  // Кириллические двойники — через коды: в тексте теста их не отличить от латинских.
  const CYR_P = '\u0440';

  it('находит договор по номеру, набранному в другой раскладке', async () => {
    const trashed = {
      ...pkg,
      deletedAt: new Date('2026-12-10T10:00:00.000Z'),
      formData: { ...pkg.formData, contract: { number: `37455${CYR_P}-7` } },
    };
    const { service, prisma } = makeService(trashed as never);
    prisma.contractDocumentPackage.findMany.mockResolvedValue([{ ...trashed, deletedBy: null }]);

    const found = await service.findTrash('REPAIR', { search: '37455p-7' });

    expect(found.total).toBe(1);
    expect(found.data.map((row) => row.id)).toEqual([PACKAGE_ID]);
    expect((await service.findTrash('REPAIR', { search: '37456p-7' })).total).toBe(0);
  });
});

describe('ContractDocumentPackageCrudService.update — разряд мастеров по договору', () => {
  /** Что в итоге записали в formData пакета. */
  const savedFormData = (prisma: { contractDocumentPackage: { update: jest.Mock } }) =>
    prisma.contractDocumentPackage.update.mock.calls[0]![0].data.formData as Record<
      string,
      unknown
    >;
  const withStoredOverride = {
    ...pkg,
    formData: { ...pkg.formData, installerGradeOverrides: { 'master-a': '6 разряд' } },
  };

  it('не супер-админ: пришедшие правки разряда по договору отбрасываются, сохранённые остаются', async () => {
    const { service, prisma } = makeService(withStoredOverride);

    await service.update(
      PACKAGE_ID,
      {
        formData: {
          ...withStoredOverride.formData,
          contract: { number: '3741р-7' },
          installerGradeOverrides: { 'master-a': '4 разряд', 'master-b': '5 разряд' },
        },
      },
      'user-1',
      'MANAGER',
    );

    const saved = savedFormData(prisma);
    expect(saved.installerGradeOverrides).toEqual({ 'master-a': '6 разряд' });
    // Остальные правки формы сохраняются как обычно
    expect(saved.contract).toEqual({ number: '3741р-7' });
  });

  it('не супер-админ: новый разряд по договору не появляется, если его раньше не было', async () => {
    const { service, prisma } = makeService();

    await service.update(
      PACKAGE_ID,
      { formData: { ...pkg.formData, installerGradeOverrides: { 'master-a': '6 разряд' } } },
      'user-1',
      'MANAGER',
    );

    expect(savedFormData(prisma)).not.toHaveProperty('installerGradeOverrides');
  });

  it('роль не передана — как у не супер-админа (разряд сохраняется прежний)', async () => {
    const { service, prisma } = makeService(withStoredOverride);

    await service.update(PACKAGE_ID, {
      formData: { ...withStoredOverride.formData, installerGradeOverrides: {} },
    });

    expect(savedFormData(prisma).installerGradeOverrides).toEqual({ 'master-a': '6 разряд' });
  });

  it('супер-админ: разряд по договору сохраняется как пришёл', async () => {
    const { service, prisma } = makeService(withStoredOverride);

    await service.update(
      PACKAGE_ID,
      { formData: { ...withStoredOverride.formData, installerGradeOverrides: {} } },
      'admin-1',
      'SUPER_ADMIN',
    );

    expect(savedFormData(prisma).installerGradeOverrides).toEqual({});
  });

  it('сохранение без formData поле разряда не затрагивает', async () => {
    const { service, prisma } = makeService(withStoredOverride);

    await service.update(PACKAGE_ID, { title: 'Ванна и туалет' }, 'user-1', 'MANAGER');

    const data = prisma.contractDocumentPackage.update.mock.calls[0]![0].data as Record<
      string,
      unknown
    >;
    expect(data).not.toHaveProperty('formData');
    expect(data.title).toBe('Ванна и туалет');
  });
});
