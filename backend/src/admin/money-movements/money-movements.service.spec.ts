import { MoneyMovementsService } from './money-movements.service';

const PACKAGE_ID = 'cmwxk0hqp00igh8dgv891jm3c';

/** Автозапись по оплате: снимок номера сделан на момент оплаты (номер ещё прежний). */
function movement(fields: Record<string, unknown> = {}) {
  const at = new Date('2026-11-26T13:49:37.892Z');
  return {
    id: 'mm_1',
    sourceId: 'pay_1',
    packageId: PACKAGE_ID,
    paymentDate: new Date('2026-11-26T00:00:00.000Z'),
    performedAt: at,
    amount: { toString: () => '100000' },
    paymentForm: 'TERMINAL',
    paymentType: 'PREPAYMENT',
    addendumNumber: null,
    basis: 'предоплата по договору',
    notes: null,
    contractNumber: '37455р-7',
    customerName: 'Соловьёва Вера Васильевна',
    direction: 'Ремонт',
    executorName: null,
    salaryRecipientName: null,
    salaryRecipientUserId: null,
    office: 'Гермес',
    originalValues: null,
    adminNote: null,
    adminNoteResolvedAt: null,
    manualReconciledAt: null,
    managerId: null,
    acceptedById: null,
    createdById: null,
    createdAt: at,
    updatedAt: at,
    manager: null,
    acceptedBy: null,
    bankReconciliationLinks: [],
    ...fields,
  };
}

function makeService(
  opts: {
    rows?: ReturnType<typeof movement>[];
    live?: Map<string, { contractNumber: string | null; customerName: string | null }>;
    livePackageIds?: string[];
  } = {},
) {
  const rows = opts.rows ?? [movement()];
  const prisma = {
    moneyMovement: {
      findMany: jest.fn().mockResolvedValue(rows),
      count: jest.fn().mockResolvedValue(rows.length),
      aggregate: jest.fn().mockResolvedValue({ _sum: { amount: null } }),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    contractDocumentGlobalTemplate: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const packageSnapshots = {
    liveSnapshotsFor: jest.fn().mockResolvedValue(opts.live ?? new Map()),
    findPackageIdsMatching: jest.fn().mockResolvedValue(opts.livePackageIds ?? []),
    refreshFromPackage: jest.fn().mockResolvedValue(0),
  };
  const salesStats = {
    loadSubstitutions: jest.fn().mockResolvedValue([]),
    managerSalesSums: jest.fn().mockResolvedValue({
      managerIds: new Set<string>(),
      manager: [],
      directionManager: [],
    }),
  };
  const service = new MoneyMovementsService(
    prisma as never,
    { getCashBalances: jest.fn().mockResolvedValue(new Map()) } as never,
    salesStats as never,
    { onSalesChanged: jest.fn() } as never,
    packageSnapshots as never,
  );
  return { service, prisma, packageSnapshots };
}

describe('MoneyMovementsService.findAll — реквизиты договора авто-записей', () => {
  it('показывает актуальный номер из пакета, а не устаревший снимок на момент оплаты', async () => {
    const { service, packageSnapshots } = makeService({
      live: new Map([
        [PACKAGE_ID, { contractNumber: '3741р-7', customerName: 'Соловьёва Вера Васильевна' }],
      ]),
    });

    const result = await service.findAll();

    expect(result.data[0]?.contractNumber).toBe('3741р-7');
    expect(result.data[0]?.customerName).toBe('Соловьёва Вера Васильевна');
    expect(packageSnapshots.liveSnapshotsFor).toHaveBeenCalledTimes(1);
  });

  it('без сверки с пакетом показывает сохранённый снимок', async () => {
    const { service } = makeService();

    const result = await service.findAll();

    expect(result.data[0]?.contractNumber).toBe('37455р-7');
  });

  it('ручную запись (без оплаты-источника) показывает как есть', async () => {
    const { service } = makeService({
      rows: [
        movement({
          sourceId: null,
          packageId: null,
          contractNumber: '3741р-0',
          paymentType: 'OTHER',
        }),
      ],
    });

    const result = await service.findAll();

    expect(result.data[0]?.contractNumber).toBe('3741р-0');
  });

  it('поиск находит запись и по актуальному номеру договора пакета', async () => {
    const { service, prisma, packageSnapshots } = makeService({ livePackageIds: [PACKAGE_ID] });

    await service.findAll({ search: '3741р-7' });

    expect(packageSnapshots.findPackageIdsMatching).toHaveBeenCalledWith('3741р-7');
    const [{ where }] = prisma.moneyMovement.findMany.mock.calls[0] as [
      { where: { OR: unknown[] } },
    ];
    expect(where.OR).toContainEqual({
      packageId: { in: [PACKAGE_ID] },
      sourceId: { not: null },
    });
  });

  // Кириллические двойники — через коды: в тексте теста их не отличить от латинских.
  const CYR_P = '\u0440';

  it('поиск находит запись, если букву номера набрали в другой раскладке («p» вместо «р»)', async () => {
    const { service, prisma, packageSnapshots } = makeService({ livePackageIds: [PACKAGE_ID] });

    await service.findAll({ search: '3741p-7' });

    // Живой пакет — по обоим вариантам строки, снимки записи — по обоим в каждой колонке.
    expect(packageSnapshots.findPackageIdsMatching).toHaveBeenCalledWith('3741p-7');
    expect(packageSnapshots.findPackageIdsMatching).toHaveBeenCalledWith(`3741${CYR_P}-7`);
    const [{ where }] = prisma.moneyMovement.findMany.mock.calls[0] as [
      { where: { OR: unknown[] } },
    ];
    expect(where.OR).toContainEqual({
      contractNumber: { contains: '3741p-7', mode: 'insensitive' },
    });
    expect(where.OR).toContainEqual({
      contractNumber: { contains: `3741${CYR_P}-7`, mode: 'insensitive' },
    });
    expect(where.OR).toContainEqual({
      packageId: { in: [PACKAGE_ID] },
      sourceId: { not: null },
    });
  });

  it('без букв-двойников поиск не плодит варианты', async () => {
    const { service, prisma, packageSnapshots } = makeService();

    await service.findAll({ search: '7713д-5' });

    expect(packageSnapshots.findPackageIdsMatching).toHaveBeenCalledTimes(1);
    const [{ where }] = prisma.moneyMovement.findMany.mock.calls[0] as [
      { where: { OR: unknown[] } },
    ];
    expect(where.OR).toHaveLength(5);
  });
});
