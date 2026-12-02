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
      finalizeFormDataNumbersOnConclude: jest.fn(),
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
