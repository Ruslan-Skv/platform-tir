import {
  contractSnapshotFromPackage,
  MoneyMovementPackageSnapshotService,
} from './money-movement-package-snapshot.service';

const PACKAGE_ID = 'cmwxk0hqp00igh8dgv891jm3c';

/** Пакет, у которого номер сменили после проведения оплаты. */
const PACKAGE = {
  formData: {
    contract: { number: ' 3741р-7 ' },
    customer: { type: 'PERSON', fullName: 'Соловьёва Вера Васильевна' },
  },
  documentObject: null,
};

function makeService(pkg: unknown = PACKAGE) {
  const prisma = {
    contractDocumentPackage: { findFirst: jest.fn().mockResolvedValue(pkg) },
    moneyMovement: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    $queryRaw: jest.fn(),
  };
  const service = new MoneyMovementPackageSnapshotService(prisma as never);
  return { service, prisma };
}

describe('contractSnapshotFromPackage', () => {
  it('номер и заказчик — из formData пакета, с обрезкой пробелов', () => {
    expect(contractSnapshotFromPackage(PACKAGE)).toEqual({
      contractNumber: '3741р-7',
      customerName: 'Соловьёва Вера Васильевна',
    });
  });

  it('заказчик — из связанного объекта, если в пакете не заполнен', () => {
    const pkg = {
      formData: { contract: { number: '3741р-7' }, customer: { fullName: '' } },
      documentObject: { customerName: 'Соловьёва В.В.' },
    };
    expect(contractSnapshotFromPackage(pkg)).toEqual({
      contractNumber: '3741р-7',
      customerName: 'Соловьёва В.В.',
    });
  });

  it('без пакета и без данных — пустые реквизиты', () => {
    expect(contractSnapshotFromPackage(null)).toEqual({
      contractNumber: null,
      customerName: null,
    });
    expect(contractSnapshotFromPackage({ formData: {} })).toEqual({
      contractNumber: null,
      customerName: null,
    });
  });
});

describe('MoneyMovementPackageSnapshotService.refreshFromPackage', () => {
  it('переписывает номер и заказчик пакета в устаревшие записи ДП по оплатам', async () => {
    const { service, prisma } = makeService();

    await expect(service.refreshFromPackage(PACKAGE_ID)).resolves.toBe(1);

    expect(prisma.contractDocumentPackage.findFirst).toHaveBeenCalledWith({
      where: { id: PACKAGE_ID },
      select: { formData: true, documentObject: { select: { customerName: true } } },
    });
    expect(prisma.moneyMovement.updateMany).toHaveBeenCalledTimes(1);
    const [args] = prisma.moneyMovement.updateMany.mock.calls[0] as [
      {
        where: Record<string, unknown>;
        data: Record<string, unknown>;
      },
    ];
    // Только автоматические записи по оплатам пакета: ручные записи не трогаем.
    expect(args.where).toMatchObject({ packageId: PACKAGE_ID, sourceId: { not: null } });
    // Устаревшие — с пустым или прежним номером ИЛИ заказчиком (достаточно одного).
    expect(args.where.OR).toEqual([
      { OR: [{ contractNumber: null }, { contractNumber: { not: '3741р-7' } }] },
      {
        OR: [{ customerName: null }, { customerName: { not: 'Соловьёва Вера Васильевна' } }],
      },
    ]);
    expect(args.where.AND).toBeUndefined();
    expect(args.data).toEqual({
      contractNumber: '3741р-7',
      customerName: 'Соловьёва Вера Васильевна',
    });
  });

  it('пустой номер в пакете (сняли бронь) снимок не затирает — правит только заказчика', async () => {
    const { service, prisma } = makeService({
      formData: { contract: { number: '' }, customer: { fullName: 'Соловьёва Вера Васильевна' } },
      documentObject: null,
    });

    await service.refreshFromPackage(PACKAGE_ID);

    const [args] = prisma.moneyMovement.updateMany.mock.calls[0] as [
      { where: Record<string, unknown>; data: Record<string, unknown> },
    ];
    expect(args.where.OR).toEqual([
      {
        OR: [{ customerName: null }, { customerName: { not: 'Соловьёва Вера Васильевна' } }],
      },
    ]);
    expect(args.data).toEqual({ customerName: 'Соловьёва Вера Васильевна' });
  });

  it('без реквизитов в пакете ничего не пишет', async () => {
    const { service, prisma } = makeService({ formData: {}, documentObject: null });

    await expect(service.refreshFromPackage(PACKAGE_ID)).resolves.toBe(0);
    expect(prisma.moneyMovement.updateMany).not.toHaveBeenCalled();
  });

  it('ошибка БД не пробрасывается — журнал не должен ломать сохранение договора', async () => {
    const { service, prisma } = makeService();
    prisma.contractDocumentPackage.findFirst.mockRejectedValue(new Error('connection lost'));

    await expect(service.refreshFromPackage(PACKAGE_ID)).resolves.toBe(0);
    expect(prisma.moneyMovement.updateMany).not.toHaveBeenCalled();
  });
});

describe('MoneyMovementPackageSnapshotService.liveSnapshotsFor', () => {
  const movement = (fields: Partial<Record<string, unknown>> = {}) => ({
    packageId: PACKAGE_ID,
    sourceId: 'pay_1',
    contractNumber: '37455р-7',
    customerName: 'Соловьёва Вера Васильевна',
    ...fields,
  });

  it('возвращает реквизиты пакетов и лечит записи с устаревшим снимком', async () => {
    const { service, prisma } = makeService();
    prisma.$queryRaw.mockResolvedValue([
      { id: PACKAGE_ID, contractNumber: '3741р-7', customerName: 'Соловьёва Вера Васильевна' },
    ]);

    const snapshots = await service.liveSnapshotsFor([movement()]);

    expect(snapshots.get(PACKAGE_ID)).toEqual({
      contractNumber: '3741р-7',
      customerName: 'Соловьёва Вера Васильевна',
    });
    expect(prisma.moneyMovement.updateMany).toHaveBeenCalledTimes(1);
  });

  it('актуальные снимки не переписывает', async () => {
    const { service, prisma } = makeService();
    prisma.$queryRaw.mockResolvedValue([
      { id: PACKAGE_ID, contractNumber: '3741р-7', customerName: 'Соловьёва Вера Васильевна' },
    ]);

    await service.liveSnapshotsFor([movement({ contractNumber: '3741р-7' })]);

    expect(prisma.moneyMovement.updateMany).not.toHaveBeenCalled();
  });

  it('ручные записи и записи без пакета не сверяет', async () => {
    const { service, prisma } = makeService();

    const snapshots = await service.liveSnapshotsFor([
      movement({ packageId: null, sourceId: null, contractNumber: 'вручную' }),
    ]);

    expect(snapshots.size).toBe(0);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('при ошибке сверки возвращает пустую карту — журнал покажет сохранённые снимки', async () => {
    const { service, prisma } = makeService();
    prisma.$queryRaw.mockRejectedValue(new Error('connection lost'));

    await expect(service.liveSnapshotsFor([movement()])).resolves.toEqual(new Map());
    expect(prisma.moneyMovement.updateMany).not.toHaveBeenCalled();
  });
});

describe('MoneyMovementPackageSnapshotService.findPackageIdsMatching', () => {
  it('возвращает id пакетов по актуальному номеру/заказчику', async () => {
    const { service, prisma } = makeService();
    prisma.$queryRaw.mockResolvedValue([{ id: PACKAGE_ID }]);

    await expect(service.findPackageIdsMatching('3741р-7')).resolves.toEqual([PACKAGE_ID]);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('при ошибке поиска возвращает пустой список', async () => {
    const { service, prisma } = makeService();
    prisma.$queryRaw.mockRejectedValue(new Error('connection lost'));

    await expect(service.findPackageIdsMatching('3741р-7')).resolves.toEqual([]);
  });
});
