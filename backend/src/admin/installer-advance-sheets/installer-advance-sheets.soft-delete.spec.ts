import { Prisma } from '@prisma/client';

import type { PrismaService } from '../../database/prisma.service';
import { InstallerAdvanceSheetDeletionService } from './installer-advance-sheet-deletion.service';
import { installerAdvanceSheetSearchWhere } from './installer-advance-sheet-search.util';
import { serializeDetail, serializeSummary } from './installer-advance-sheet.serializer';
import { InstallerAdvanceSheetsService } from './installer-advance-sheets.service';

/** 30.12.2026 13:00 по Москве. */
const NOW = new Date('2026-12-30T10:00:00.000Z');

const installer = { id: 'inst-1', fullName: 'Иванов Иван', grade: '6' };
const admin = { id: 'user-1', email: 'admin@example.ru', firstName: 'Пётр', lastName: 'Сидоров' };

const amount = (value: number) => new Prisma.Decimal(value);

/** Ведомость в списке (SHEET_INCLUDE): три строки, одна выплачена. */
function makeSummarySheet(overrides: Record<string, unknown> = {}) {
  return {
    id: 'sheet-1',
    number: 42,
    createdAt: NOW,
    note: null,
    installer,
    createdBy: null,
    deletedAt: null,
    deletedBy: null,
    items: [
      { amount: amount(5000), status: 'PAID' },
      { amount: amount(3000), status: 'PENDING' },
      { amount: amount(-500), status: 'PENDING' },
    ],
    ...overrides,
  };
}

/** Строка карточки по подписанному договору ремонта; repairs — его проекты план-графика. */
function makeDetailItem(
  overrides: Record<string, unknown> = {},
  repairs: Array<{ status: string }> = [{ status: 'IN_PROGRESS' }],
) {
  return {
    id: 'item-1',
    packageId: 'pkg-1',
    purpose: null,
    amount: amount(5000),
    status: 'PENDING',
    paidAt: null,
    paymentMethod: null,
    paidById: null,
    paidBy: null,
    comments: [],
    advance: null,
    package: {
      id: 'pkg-1',
      kind: 'REPAIR',
      status: 'CONTRACT_CONCLUDED',
      formData: { contract: { number: '77/5/1р-8' } },
      repairScheduleProjects: repairs,
    },
    ...overrides,
  };
}

/** Карточка ведомости (DETAIL_INCLUDE): одна невыплаченная строка. */
function makeDetailSheet(overrides: Record<string, unknown> = {}, item = makeDetailItem()) {
  return { ...makeSummarySheet(), updatedAt: NOW, items: [item], ...overrides };
}

type TxOperations = unknown[] | ((tx: unknown) => Promise<unknown>);

/** Сервис с prisma-моками; sheet — что отдаёт findUnique (карточка ведомости). */
function makeService(options: { sheet?: unknown } = {}) {
  const findMany = jest.fn().mockResolvedValue([]);
  const findUnique = jest.fn();
  if (options.sheet !== undefined) findUnique.mockResolvedValue(options.sheet);
  const update = jest.fn().mockResolvedValue({});
  const del = jest.fn();
  const create = jest.fn();
  const bellDeleteMany = jest.fn().mockResolvedValue({ count: 2 });
  const itemDeleteMany = jest.fn().mockResolvedValue({ count: 1 });
  const itemDelete = jest.fn().mockResolvedValue({});
  const prisma = {
    installerMaster: {
      findUnique: jest.fn().mockResolvedValue({ id: 'inst-1', fullName: 'Иванов Иван' }),
    },
    contractDocumentPackage: { findMany: jest.fn().mockResolvedValue([{ id: 'pkg-1' }]) },
    installerAdvanceSheet: {
      findMany,
      count: jest.fn().mockResolvedValue(0),
      findUnique,
      update,
      delete: del,
      create,
    },
    installerAdvanceSheetItem: { deleteMany: itemDeleteMany, delete: itemDelete },
    installerAdvanceSheetBellEvent: { deleteMany: bellDeleteMany },
    $transaction: jest.fn(
      async (operations: TxOperations): Promise<unknown> =>
        typeof operations === 'function'
          ? operations(prisma)
          : Promise.all(operations as Promise<never>[]),
    ),
  };
  const payments = { payItem: jest.fn(), payAll: jest.fn(), unpayItem: jest.fn() };
  const deletion = new InstallerAdvanceSheetDeletionService(prisma as unknown as PrismaService);
  const service = new InstallerAdvanceSheetsService(
    prisma as unknown as PrismaService,
    { onCreated: jest.fn() } as never,
    payments as never,
    deletion,
  );
  return {
    service,
    deletion,
    findMany,
    count: prisma.installerAdvanceSheet.count as jest.Mock,
    update,
    del,
    create,
    bellDeleteMany,
    itemDeleteMany,
    itemDelete,
    payments,
  };
}

describe('Ведомость авансов: статус договора в карточке', () => {
  it('подписанный договор ремонта показывает статус план-графика, а не «Договор заключён»', () => {
    const detail = serializeDetail(makeDetailSheet() as never);

    expect(detail.items[0]).toMatchObject({
      packageStatus: 'CONTRACT_CONCLUDED',
      repairStatus: 'IN_PROGRESS',
    });
  });

  it.each(['NEW', 'IN_PROGRESS', 'CLOSED'])(
    'статус проекта план-графика %s отдаётся как есть',
    (status) => {
      const detail = serializeDetail(
        makeDetailSheet({}, makeDetailItem({}, [{ status }])) as never,
      );

      expect(detail.items[0].repairStatus).toBe(status);
    },
  );

  it('нет действующего проекта в план-графике — null', () => {
    const inTrash = makeDetailSheet({}, makeDetailItem({}, []));
    const otherDirection = makeDetailSheet(
      {},
      makeDetailItem({ package: { ...makeDetailItem().package, repairScheduleProjects: [] } }),
    );
    const noPackage = makeDetailSheet({}, makeDetailItem({ packageId: null, package: null }));

    for (const sheet of [inTrash, otherDirection, noPackage]) {
      expect(serializeDetail(sheet as never).items[0].repairStatus).toBeNull();
    }
  });
});

describe('Ведомость авансов: мягкое удаление', () => {
  it('удалённая ведомость — DELETED со следом удаления (когда и кто)', () => {
    const summary = serializeSummary(
      makeSummarySheet({ deletedAt: NOW, deletedBy: admin }) as never,
    );

    expect(summary).toMatchObject({
      status: 'DELETED',
      deletedAt: '2026-12-30T10:00:00.000Z',
      deletedBy: { id: 'user-1', name: 'Пётр Сидоров' },
    });
  });

  it('действующая ведомость — статус по строкам, следа удаления нет', () => {
    expect(serializeSummary(makeSummarySheet() as never)).toMatchObject({
      status: 'PENDING',
      deletedAt: null,
      deletedBy: null,
    });
  });

  it('список всегда без удалённых — без фильтра, в статусах и в невыплаченных (чипы план-графика)', async () => {
    const { service, findMany } = makeService();
    const requests: Array<Parameters<typeof service.findAll>[0]> = [
      {},
      { status: 'PENDING' },
      { status: 'QUESTION' },
      { status: 'PAID' },
      { unpaid: true, packageKind: 'REPAIR' },
    ];

    for (const params of requests) {
      await service.findAll(params);
    }

    expect(findMany).toHaveBeenCalledTimes(requests.length);
    for (const [query] of findMany.mock.calls) {
      expect(query.where).toMatchObject({ deletedAt: null });
    }
    // Условия «есть невыплаченные строки» и направления остались; deletedAt в AND не дублируется.
    const unpaidWhere = findMany.mock.calls[4][0].where as { AND: Record<string, unknown>[] };
    expect(unpaidWhere.AND).toEqual(
      expect.arrayContaining([
        { items: { some: { status: { not: 'PAID' } } } },
        { items: { some: { package: { kind: { in: ['REPAIR'] } } } } },
      ]),
    );
    expect(unpaidWhere.AND).not.toContainEqual({ deletedAt: null });
  });

  it('фильтр по направлениям — список через запятую (график ОДПЖ); неизвестное направление — ошибка', async () => {
    const { service, findMany } = makeService();

    await service.findAll({
      unpaid: true,
      packageKind: ' WINDOWS,DOORS ,CEILINGS,BLINDS,DOORS',
    });

    const where = findMany.mock.calls[0][0].where as { AND: Record<string, unknown>[] };
    expect(where.AND).toEqual(
      expect.arrayContaining([
        { items: { some: { status: { not: 'PAID' } } } },
        {
          items: {
            some: { package: { kind: { in: ['WINDOWS', 'DOORS', 'CEILINGS', 'BLINDS'] } } },
          },
        },
      ]),
    );

    await expect(service.findAll({ packageKind: 'REPAIR,UNKNOWN' })).rejects.toThrow(
      'Неизвестное направление договора: UNKNOWN',
    );
  });

  it('поиск — общий для списка и корзины: № ведомости, мастер, договор, заказчик, назначение', () => {
    expect(installerAdvanceSheetSearchWhere('')).toEqual({});
    expect(installerAdvanceSheetSearchWhere('   ')).toEqual({});

    const byNumber = installerAdvanceSheetSearchWhere(' 42 ');
    expect(byNumber.OR).toEqual(expect.arrayContaining([{ number: 42 }]));
    // Текст, не являющийся номером, за номер ведомости не считается.
    expect(installerAdvanceSheetSearchWhere('42а').OR).not.toContainEqual({ number: 42 });

    const byWord = installerAdvanceSheetSearchWhere('Иван');
    expect(byWord.OR).toEqual(
      expect.arrayContaining([
        { installer: { fullName: { contains: 'Иван', mode: 'insensitive' } } },
        {
          items: {
            some: {
              package: { formData: { path: ['contract', 'number'], string_contains: 'Иван' } },
            },
          },
        },
        {
          items: {
            some: {
              package: {
                formData: { path: ['customer', 'fullName'], string_contains: 'Иван' },
              },
            },
          },
        },
        { items: { some: { purpose: { contains: 'Иван', mode: 'insensitive' } } } },
      ]),
    );
  });

  it('remove помечает ведомость удалённой и убирает события колокольчика, строки не удаляет', async () => {
    const { service, update, del, bellDeleteMany } = makeService({
      sheet: makeDetailSheet({}, makeDetailItem({ status: 'QUESTION' })),
    });

    await service.remove('sheet-1', 'user-1');

    expect(del).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'sheet-1' },
        data: expect.objectContaining({ deletedById: 'user-1', deletedAt: expect.any(Date) }),
      }),
    );
    expect(bellDeleteMany).toHaveBeenCalledWith({ where: { sheetId: 'sheet-1' } });
  });

  it('remove дважды — ошибка', async () => {
    const { service } = makeService({
      sheet: makeDetailSheet({ deletedAt: NOW, deletedBy: admin }),
    });

    await expect(service.remove('sheet-1', 'user-1')).rejects.toThrow('уже удалена');
  });

  it('ведомость с выданными строками не удаляется', async () => {
    const { service, update, del } = makeService({ sheet: makeSummarySheet() });

    await expect(service.remove('sheet-1', 'user-1')).rejects.toThrow('с выданными строками');

    expect(del).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('выплата удалённой ведомости не проводится', async () => {
    const { service, payments } = makeService({ sheet: makeDetailSheet({ deletedAt: NOW }) });
    const dto = { paidAt: '2026-12-30' };

    await expect(service.payAll('sheet-1', dto, 'user-1')).rejects.toThrow('Ведомость удалена');
    await expect(service.payItem('sheet-1', 'item-1', dto, 'user-1')).rejects.toThrow(
      'Ведомость удалена',
    );

    expect(payments.payAll).not.toHaveBeenCalled();
    expect(payments.payItem).not.toHaveBeenCalled();
  });

  it('правка удалённой ведомости отклоняется', async () => {
    const { service } = makeService({ sheet: makeDetailSheet({ deletedAt: NOW }) });

    await expect(service.update('sheet-1', { note: 'правка' })).rejects.toThrow(
      'Ведомость удалена',
    );
  });

  it('автообъединение за день не подмешивает строки в удалённую ведомость', async () => {
    const { service, findMany, create } = makeService();
    create.mockResolvedValue(makeSummarySheet({ items: [] }));

    await service.create({ installerId: 'inst-1', items: [{ packageId: 'pkg-1', amount: 5000 }] });

    expect(findMany.mock.calls[0][0].where).toMatchObject({
      installerId: 'inst-1',
      deletedAt: null,
    });
  });
});

describe('Ведомость авансов: корзина', () => {
  it('счётчик — число ведомостей в корзине', async () => {
    const { deletion, count } = makeService();
    count.mockResolvedValue(7);

    await expect(deletion.trashCount()).resolves.toBe(7);
    expect(count).toHaveBeenCalledWith({ where: { deletedAt: { not: null } } });
  });

  it('корзина — только удалённые, недавно удалённые сверху, с поиском и пагинацией', async () => {
    const { deletion, findMany, count } = makeService();
    findMany.mockResolvedValue([makeSummarySheet({ deletedAt: NOW, deletedBy: admin })]);
    count.mockResolvedValue(23);

    const trash = await deletion.findTrash({ search: ' 42 ', page: 3, limit: 10 });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { deletedAt: { not: null }, OR: expect.arrayContaining([{ number: 42 }]) },
        orderBy: { deletedAt: 'desc' },
        take: 10,
        skip: 20,
      }),
    );
    expect(count).toHaveBeenCalledWith({
      where: { deletedAt: { not: null }, OR: expect.any(Array) },
    });
    expect(trash).toMatchObject({
      total: 23,
      page: 3,
      limit: 10,
      totalPages: 3,
      data: [expect.objectContaining({ status: 'DELETED' })],
    });
  });

  it('восстановление возвращает ведомость в список и очищает след удаления', async () => {
    const { deletion, update } = makeService({
      sheet: makeSummarySheet({ deletedAt: NOW, deletedBy: admin }),
    });
    update.mockResolvedValue(makeSummarySheet());

    const restored = await deletion.restore('sheet-1');

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'sheet-1' },
        data: { deletedAt: null, deletedById: null },
      }),
    );
    expect(restored).toMatchObject({ status: 'PENDING', deletedAt: null, deletedBy: null });
  });

  it('восстановить ведомость не из корзины — ошибка', async () => {
    const { deletion, update } = makeService({ sheet: makeSummarySheet() });

    await expect(deletion.restore('sheet-1')).rejects.toThrow('не в корзине');

    expect(update).not.toHaveBeenCalled();
  });
});

/** Частично выплаченная ведомость: строка pkg-1 выдана, строка pkg-2 ещё ждёт. */
function makePartialSheet() {
  return makeDetailSheet(
    {
      items: [
        makeDetailItem({ status: 'PAID' }),
        makeDetailItem({ id: 'item-2', packageId: 'pkg-2' }),
      ],
    },
    makeDetailItem({ status: 'PAID' }),
  );
}

describe('Ведомость авансов: закрытие частично выплаченной редактированием', () => {
  it('последнюю невылаченную строку можно убрать, если есть выданные — ведомость закрывается', async () => {
    const { service, itemDeleteMany, update } = makeService({ sheet: makePartialSheet() });

    const detail = await service.update(
      'sheet-1',
      { items: [] },
      { id: 'user-1', role: 'BRIGADIER' },
    );

    // Невылаченные строки удалены, новых нет; выплаченные не тронуты.
    expect(itemDeleteMany).toHaveBeenCalledWith({
      where: { sheetId: 'sheet-1', status: { not: 'PAID' } },
    });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'sheet-1' }, data: { items: { create: [] } } }),
    );
    expect(detail).toMatchObject({ id: 'sheet-1' });
  });

  it('убрать все строки из ведомости без выплат нельзя — такую удаляют в корзину', async () => {
    const { service, itemDeleteMany } = makeService({ sheet: makeDetailSheet() });

    await expect(service.update('sheet-1', { items: [] })).rejects.toThrow(
      'Добавьте хотя бы одну строку ведомости',
    );

    expect(itemDeleteMany).not.toHaveBeenCalled();
  });
});

describe('Ведомость авансов: «корзинка» в строке (убрать невылаченный расчёт)', () => {
  it('невылаченная строка удаляется, выплаченная строка ведомости не трогается', async () => {
    const { service, itemDelete } = makeService({ sheet: makePartialSheet() });

    const detail = await service.removeItem('sheet-1', 'item-2');

    expect(itemDelete).toHaveBeenCalledWith({ where: { id: 'item-2' } });
    expect(detail).toMatchObject({ id: 'sheet-1' });
  });

  it('выплаченную строку убрать нельзя — сначала отменяют выплату', async () => {
    const { service, itemDelete } = makeService({ sheet: makePartialSheet() });

    await expect(service.removeItem('sheet-1', 'item-1')).rejects.toThrow(
      'сначала отмените выплату',
    );

    expect(itemDelete).not.toHaveBeenCalled();
  });

  it('единственную строку ведомости без выплат убрать нельзя — для этого корзина', async () => {
    const { service, itemDelete } = makeService({ sheet: makeDetailSheet() });

    await expect(service.removeItem('sheet-1', 'item-1')).rejects.toThrow(
      'уберите ведомость в корзину',
    );

    expect(itemDelete).not.toHaveBeenCalled();
  });

  it('строки ведомости в корзине не убирают', async () => {
    const { service, itemDelete } = makeService({
      sheet: makeDetailSheet({ deletedAt: NOW, deletedBy: admin }),
    });

    await expect(service.removeItem('sheet-1', 'item-1')).rejects.toThrow('Ведомость удалена');

    expect(itemDelete).not.toHaveBeenCalled();
  });
});
