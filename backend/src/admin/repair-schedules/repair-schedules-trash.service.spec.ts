import { RepairSchedulesTrashService } from './repair-schedules-trash.service';

/** Удалённый договор 7751р-8: живой номер в пакете, снимок номера на проекте устарел. */
function makeRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'project-1',
    status: 'IN_PROGRESS',
    contractNumber: '77/5/1р-8',
    workScope: null,
    installerId: null,
    installerName: null,
    packageId: 'package-1',
    customerName: null,
    customerAddress: null,
    customerPhone: null,
    contractSum: null,
    payoutSum: null,
    furnitureInfo: null,
    workPeriodDays: null,
    workStartActDate: null,
    workCloseActDate: null,
    plannedStartDate: null,
    closedAt: null,
    note: null,
    createdById: null,
    updatedById: null,
    deletedById: null,
    deletedBy: null,
    createdAt: new Date('2026-09-17T15:40:00.000Z'),
    updatedAt: new Date('2026-12-08T19:10:00.000Z'),
    entries: [],
    installer: null,
    package: {
      id: 'package-1',
      kind: 'REPAIR',
      title: null,
      status: 'CONTRACT_CONCLUDED',
      formData: { contract: { number: '7751р-8' } },
      createdAt: new Date('2026-09-17T15:22:00.000Z'),
      payments: [],
    },
    ...overrides,
  };
}

function makeService(rows: unknown[]) {
  const deleteMany = jest.fn(async () => ({ count: 0 }));
  const findMany = jest
    .fn<Promise<unknown[]>, [args: Record<string, unknown>]>()
    .mockResolvedValue(rows);
  const service = new RepairSchedulesTrashService({
    repairScheduleProject: { deleteMany, findMany },
  } as never);
  return { service, findMany };
}

describe('RepairSchedulesTrashService.findTrash', () => {
  it('находит договор по живому номеру из пакета, когда снимок номера устарел', async () => {
    const { service } = makeService([makeRow()]);

    const found = await service.findTrash({ search: '7751р-8' });

    expect(found.data.map((row) => row.id)).toEqual(['project-1']);
    expect(found.total).toBe(1);
  });

  it('находит договор, если букву номера набрали в другой раскладке', async () => {
    const { service } = makeService([makeRow()]);

    expect((await service.findTrash({ search: '7751p-8' })).total).toBe(1);
    expect((await service.findTrash({ search: '7752' })).total).toBe(0);
  });

  it('пагинация считается по строкам, прошедшим поиск', async () => {
    const { service, findMany } = makeService([
      makeRow({ id: 'project-1', deletedAt: new Date('2026-12-10T10:00:00.000Z') }),
      makeRow({ id: 'project-2', deletedAt: new Date('2026-12-09T10:00:00.000Z') }),
    ]);

    const found = await service.findTrash({ search: '7751р-8', page: 2, limit: 1 });

    expect(found.data.map((row) => row.id)).toEqual(['project-2']);
    expect(found.total).toBe(2);
    expect(found.totalPages).toBe(2);
    expect(found.data[0]?.permanentDeleteAt).toBe('2027-01-08T10:00:00.000Z');
    // Выборка корзины — целиком, без skip/take: поиск идёт в памяти.
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { deletedAt: { not: null } } }),
    );
    expect(findMany.mock.calls[0]?.[0]).not.toHaveProperty('skip');
  });

  it('без запроса показывает все строки корзины', async () => {
    const { service } = makeService([
      makeRow({ id: 'project-1', deletedAt: new Date('2026-12-10T10:00:00.000Z') }),
      makeRow({ id: 'project-2', deletedAt: new Date('2026-12-09T10:00:00.000Z') }),
    ]);

    const found = await service.findTrash({ limit: 1 });

    expect(found.data.map((row) => row.id)).toEqual(['project-1']);
    expect(found.total).toBe(2);
  });
});
