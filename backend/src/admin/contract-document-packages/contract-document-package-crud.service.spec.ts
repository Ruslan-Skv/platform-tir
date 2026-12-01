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

function makeService() {
  const prisma = {
    contractDocumentPackage: {
      findUnique: jest.fn().mockResolvedValue(pkg),
      update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        ...pkg,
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
