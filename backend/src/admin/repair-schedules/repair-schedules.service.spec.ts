import { PACKAGE_NOT_IN_TRASH } from '../contract-document-packages/shared/package-not-in-trash';
import { RepairSchedulesService } from './repair-schedules.service';

type Row = Record<string, unknown>;
type SearchCondition = { contains?: string; mode?: string };
type Where = { OR?: Array<Record<string, SearchCondition | undefined>> };
type FindManyArgs = { where?: Where };

/**
 * Эмуляция поиска Prisma по сохранённым колонкам строки (`contains` без учёта
 * регистра): так тест видит, что БД вернула бы по снимкам полей проекта.
 */
function applySearchWhere(rows: Row[], where: Where | undefined): Row[] {
  const conditions = where?.OR;
  if (!conditions) return rows;
  return rows.filter((row) =>
    conditions.some((condition) =>
      Object.entries(condition).some(([field, op]) => {
        const value = row[field];
        return (
          typeof value === 'string' &&
          typeof op?.contains === 'string' &&
          value.toLowerCase().includes(op.contains.toLowerCase())
        );
      }),
    ),
  );
}

/** Строка план-графика в том виде, в каком её возвращает Prisma с PROJECT_INCLUDE. */
function makeRow(overrides: Row = {}): Row {
  return {
    id: 'project-1',
    status: 'IN_PROGRESS',
    contractNumber: null,
    workScope: null,
    installerId: null,
    installerName: null,
    packageId: null,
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
    createdAt: new Date('2026-09-17T15:40:00.000Z'),
    updatedAt: new Date('2026-12-08T19:10:00.000Z'),
    entries: [],
    installer: null,
    package: null,
    ...overrides,
  };
}

/** Пакет «Ремонт» с живым номером договора в formData (в договоре — кириллическая «р»). */
function repairPackage(formData: Record<string, unknown>) {
  return {
    id: 'package-1',
    kind: 'REPAIR',
    title: null,
    status: 'CONTRACT_CONCLUDED',
    formData,
    createdAt: new Date('2026-09-17T15:22:00.000Z'),
    payments: [],
  };
}

function makeService(rows: Row[] = []) {
  const queries: FindManyArgs[] = [];
  const findMany = jest.fn(async (args: FindManyArgs) => {
    queries.push(args);
    return applySearchWhere(rows, args.where);
  });
  const rowEnrichment = {
    withContractInstallers: jest.fn((list: unknown[]) => list),
    withSalarySummaries: jest.fn(async (list: unknown[]) => list),
  };
  const service = new RepairSchedulesService(
    { repairScheduleProject: { findMany } } as never,
    {} as never,
    {} as never,
    rowEnrichment as never,
  );
  return { service, queries };
}

/** Договор 7751р-8: живой номер в пакете, снимок номера на проекте устарел. */
const packageRow = makeRow({
  contractNumber: '77/5/1р-8',
  packageId: 'package-1',
  package: repairPackage({ contract: { number: '7751р-8' } }),
});

describe('RepairSchedulesService.findAll', () => {
  it('не показывает проекты договоров, удалённых в корзину пакетов документов', async () => {
    const { service, queries } = makeService();

    await service.findAll({});

    expect(queries[0]?.where).toEqual(
      expect.objectContaining({ deletedAt: null, AND: [PACKAGE_NOT_IN_TRASH] }),
    );
  });

  it('находит договор по живому номеру из пакета, когда снимок номера на проекте устарел', async () => {
    const { service, queries } = makeService([packageRow]);

    const result = await service.findAll({ search: '7751р-8' });

    expect(result.map((row) => row.id)).toEqual(['project-1']);
    // Поиск не уходит в БД по сохранённому снимку — только общие фильтры списка.
    expect(queries[0]?.where).toEqual(
      expect.objectContaining({ deletedAt: null, AND: [PACKAGE_NOT_IN_TRASH] }),
    );
    expect(queries[0]?.where).not.toHaveProperty('OR');
  });

  it('находит договор, если букву номера набрали в другой раскладке', async () => {
    const rows = [packageRow];

    expect(await makeService(rows).service.findAll({ search: '7751p-8' })).toHaveLength(1);
    expect(await makeService(rows).service.findAll({ search: '7751P-8' })).toHaveLength(1);

    // И наоборот: в снимке латинская «p», набрали кириллическую «р».
    const latinRow = makeRow({ contractNumber: '1931p-1' });
    expect(await makeService([latinRow]).service.findAll({ search: '1931р-1' })).toHaveLength(1);
  });

  it('ищет по заказчику, адресу, мастеру и объёму работ и отсекает чужое', async () => {
    const { service } = makeService([
      makeRow({ id: 'by-name', customerName: 'Иванова Ирина Олеговна' }),
      makeRow({ id: 'by-address', customerAddress: 'Мурманск, Ленина 5-12' }),
      makeRow({ id: 'by-installer', installerName: 'Кулинин Ярослав' }),
      makeRow({ id: 'by-scope', workScope: 'Ремонт кухни' }),
    ]);

    expect((await service.findAll({ search: 'ирина' })).map((row) => row.id)).toEqual(['by-name']);
    expect((await service.findAll({ search: 'Ленина 5' })).map((row) => row.id)).toEqual([
      'by-address',
    ]);
    expect((await service.findAll({ search: 'кулинин' })).map((row) => row.id)).toEqual([
      'by-installer',
    ]);
    expect((await service.findAll({ search: 'кухни' })).map((row) => row.id)).toEqual(['by-scope']);
    expect(await service.findAll({ search: 'петрова' })).toEqual([]);
  });

  it('пустой запрос не отсекает строки', async () => {
    const { service } = makeService([packageRow]);

    expect(await service.findAll({ search: '   ' })).toHaveLength(1);
  });
});

describe('RepairSchedulesService.findMy', () => {
  it('не показывает монтажнику проекты договоров из корзины пакетов документов', async () => {
    const { service, queries } = makeService();

    await service.findMy('user1');

    expect(queries[0]?.where).toEqual(
      expect.objectContaining({
        deletedAt: null,
        installer: { userId: 'user1' },
        AND: [PACKAGE_NOT_IN_TRASH],
      }),
    );
  });

  it('ищет монтажнику по живому номеру из пакета независимо от раскладки', async () => {
    const { service } = makeService([packageRow]);

    expect(await service.findMy('user1', { search: '7751p-8' })).toHaveLength(1);
    expect(await service.findMy('user1', { search: '7752' })).toEqual([]);
  });
});
