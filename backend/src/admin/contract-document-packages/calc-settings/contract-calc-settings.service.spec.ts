import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ContractDocumentPackageKind, ContractDocumentPackageStatus } from '@prisma/client';

import type { PrismaService } from '../../../database/prisma.service';
import {
  applyContractCalcSettingsFrom,
  deleteScheduledContractCalcSettingsPeriod,
  listContractCalcSettingsHistory,
  resolveContractCalcSettingsForPackage,
} from './contract-calc-settings.service';

const CEILINGS = ContractDocumentPackageKind.CEILINGS;
const WINDOWS = ContractDocumentPackageKind.WINDOWS;
const REPAIR = ContractDocumentPackageKind.REPAIR;
const CONCLUDED = ContractDocumentPackageStatus.CONTRACT_CONCLUDED;
const IN_PROGRESS = ContractDocumentPackageStatus.IN_PROGRESS;

/** 12.12.2026 13:20 по Москве. */
const NOW = new Date('2026-12-12T10:20:30.000Z');

type Row = {
  id: string;
  kind: ContractDocumentPackageKind;
  dateFrom: Date;
  windowsWorkOrderMarkupPercent: number | null;
  ceilingsWorkOrderCornerPrice: number | null;
  repairWorkOrderMarkupPercent: number | null;
  repairWorkOrderTaxPercent: number | null;
  repairWorkStartMinPayPercent: number | null;
  createdAt: Date | null;
  changedBy: { firstName: string | null; lastName: string | null } | null;
};

type Where = {
  kind?: ContractDocumentPackageKind;
  id?: string;
  dateFrom?: { gte?: Date; gt?: Date };
};

const emptyValues = {
  windowsWorkOrderMarkupPercent: null,
  ceilingsWorkOrderCornerPrice: null,
  repairWorkOrderMarkupPercent: null,
  repairWorkOrderTaxPercent: null,
  repairWorkStartMinPayPercent: null,
};

function row(
  id: string,
  kind: ContractDocumentPackageKind,
  dateFrom: string,
  values: Record<string, unknown>,
): Row {
  return {
    ...emptyValues,
    ...values,
    id,
    kind,
    dateFrom: new Date(dateFrom),
    createdAt: NOW,
    changedBy: null,
  };
}

function matchesWhere(target: Row, where: Where = {}): boolean {
  if (where.kind !== undefined && target.kind !== where.kind) return false;
  if (where.id !== undefined && target.id !== where.id) return false;
  if (where.dateFrom?.gte && target.dateFrom < where.dateFrom.gte) return false;
  if (where.dateFrom?.gt && target.dateFrom <= where.dateFrom.gt) return false;
  return true;
}

/** Prisma с историей периодов в памяти: where применяется как база. */
function makePrisma(initial: Row[]) {
  const rows = initial.map((item) => ({ ...item }));
  let seq = initial.length;
  const findMany = jest
    .fn()
    .mockImplementation(async ({ where }: { where?: Where }) =>
      rows.filter((item) => matchesWhere(item, where)),
    );
  const findUnique = jest
    .fn()
    .mockImplementation(
      async ({ where }: { where: { id: string } }) =>
        rows.find((item) => item.id === where.id) ?? null,
    );
  const deleteMany = jest.fn().mockImplementation(async ({ where }: { where: Where }) => {
    const remaining = rows.filter((item) => !matchesWhere(item, where));
    const count = rows.length - remaining.length;
    rows.splice(0, rows.length, ...remaining);
    return { count };
  });
  const create = jest
    .fn()
    .mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
      const created = {
        ...(data as unknown as Row),
        id: `new_${++seq}`,
        createdAt: NOW,
        changedBy: null,
      };
      rows.push(created);
      return created;
    });
  const $transaction = jest
    .fn()
    .mockImplementation(async (run: (tx: unknown) => Promise<unknown>) =>
      run({ contractDocumentCalcSettingsPeriod: { findMany, deleteMany, create } }),
    );
  const prisma = {
    $transaction,
    contractDocumentCalcSettingsPeriod: { findMany, findUnique, deleteMany },
  };
  return {
    prisma: prisma as unknown as PrismaService,
    rows,
    $transaction,
    findMany,
    findUnique,
    deleteMany,
    create,
  };
}

const EPOCH = '1970-01-01T00:00:00.000Z';

describe('applyContractCalcSettingsFrom', () => {
  it('с момента сохранения: период начинается сейчас, сохраняемые поля — поверх действующих', async () => {
    const { prisma, $transaction, deleteMany, create, rows } = makePrisma([
      row('p0', CEILINGS, EPOCH, {
        windowsWorkOrderMarkupPercent: 33,
        ceilingsWorkOrderCornerPrice: 300,
      }),
    ]);

    const result = await applyContractCalcSettingsFrom(prisma, {
      kind: CEILINGS,
      patch: { windowsWorkOrderMarkupPercent: 40 },
      changedById: 'user_1',
      now: NOW,
    });

    // Удаление запланированных и запись нового периода — одна транзакция.
    expect($transaction).toHaveBeenCalledTimes(1);
    expect(deleteMany).toHaveBeenCalledWith({
      where: { kind: CEILINGS, dateFrom: { gte: NOW } },
    });
    expect(create).toHaveBeenCalledWith({
      data: {
        kind: CEILINGS,
        dateFrom: NOW,
        ...emptyValues,
        windowsWorkOrderMarkupPercent: 40,
        ceilingsWorkOrderCornerPrice: 300,
        changedById: 'user_1',
      },
      select: expect.objectContaining({ kind: true, dateFrom: true }),
    });
    expect(result).toEqual({
      moment: NOW,
      values: {
        windowsWorkOrderMarkupPercent: 40,
        ceilingsWorkOrderCornerPrice: 300,
        repairWorkOrderMarkupPercent: null,
        repairWorkOrderTaxPercent: null,
        repairWorkStartMinPayPercent: 70,
      },
    });
    // Прежний период остаётся: договоры, подписанные до сейчас, считаются по нему.
    expect(rows.map((item) => [item.id, item.windowsWorkOrderMarkupPercent])).toEqual([
      ['p0', 33],
      ['new_2', 40],
    ]);
  });

  it('с будущей даты: запланированные с этой даты и позже заменяются, более ранние — в основе', async () => {
    const { prisma, deleteMany, create, rows } = makePrisma([
      row('p0', WINDOWS, EPOCH, { windowsWorkOrderMarkupPercent: 33 }),
      row('p1', WINDOWS, '2026-12-14T21:00:00.000Z', { windowsWorkOrderMarkupPercent: 35 }),
      row('p2', WINDOWS, '2026-12-19T21:00:00.000Z', { windowsWorkOrderMarkupPercent: 99 }),
    ]);

    await applyContractCalcSettingsFrom(prisma, {
      kind: WINDOWS,
      patch: { windowsWorkOrderMarkupPercent: 40 },
      applyFromDate: '2026-12-18',
      now: NOW,
    });

    expect(deleteMany).toHaveBeenCalledWith({
      where: { kind: WINDOWS, dateFrom: { gte: new Date('2026-12-17T21:00:00.000Z') } },
    });
    expect(create.mock.calls[0]![0].data).toMatchObject({
      dateFrom: new Date('2026-12-17T21:00:00.000Z'),
      windowsWorkOrderMarkupPercent: 40,
    });
    expect(rows.map((item) => [item.id, item.windowsWorkOrderMarkupPercent])).toEqual([
      ['p0', 33],
      ['p1', 35],
      ['new_4', 40],
    ]);
  });

  it('с момента сохранения отменяет запланированные изменения', async () => {
    const { prisma, rows } = makePrisma([
      row('p0', WINDOWS, EPOCH, { windowsWorkOrderMarkupPercent: 33 }),
      row('p1', WINDOWS, '2026-12-19T21:00:00.000Z', { windowsWorkOrderMarkupPercent: 40 }),
    ]);

    await applyContractCalcSettingsFrom(prisma, {
      kind: WINDOWS,
      patch: { windowsWorkOrderMarkupPercent: 35 },
      now: NOW,
    });

    expect(rows.map((item) => [item.id, item.windowsWorkOrderMarkupPercent])).toEqual([
      ['p0', 33],
      ['new_3', 35],
    ]);
  });

  it('явный null сбрасывает значение (строка «Углы» не добавляется)', async () => {
    const { prisma, create } = makePrisma([
      row('p0', CEILINGS, EPOCH, { ceilingsWorkOrderCornerPrice: 300 }),
    ]);

    await applyContractCalcSettingsFrom(prisma, {
      kind: CEILINGS,
      patch: { windowsWorkOrderMarkupPercent: 33, ceilingsWorkOrderCornerPrice: null },
      now: NOW,
    });

    expect(create.mock.calls[0]![0].data.ceilingsWorkOrderCornerPrice).toBeNull();
  });

  it('без истории направления — значения по умолчанию с сохранёнными полями', async () => {
    const { prisma, create } = makePrisma([]);

    const result = await applyContractCalcSettingsFrom(prisma, {
      kind: REPAIR,
      patch: { repairWorkOrderMarkupPercent: 20, repairWorkOrderTaxPercent: 6 },
      now: NOW,
    });

    expect(create.mock.calls[0]![0].data).toMatchObject({
      windowsWorkOrderMarkupPercent: null,
      repairWorkOrderMarkupPercent: 20,
      repairWorkOrderTaxPercent: 6,
    });
    expect(result.values.repairWorkStartMinPayPercent).toBe(70);
  });

  it('прошедшая дата отклоняется без обращения к базе', async () => {
    const { prisma, $transaction } = makePrisma([]);

    await expect(
      applyContractCalcSettingsFrom(prisma, {
        kind: WINDOWS,
        patch: { windowsWorkOrderMarkupPercent: 40 },
        applyFromDate: '2026-12-11',
        now: NOW,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect($transaction).not.toHaveBeenCalled();
  });

  it('некорректная дата — 400 с текстом ошибки', async () => {
    const { prisma } = makePrisma([]);

    await expect(
      applyContractCalcSettingsFrom(prisma, {
        kind: WINDOWS,
        patch: { windowsWorkOrderMarkupPercent: 40 },
        applyFromDate: '18.12.2026',
        now: NOW,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('resolveContractCalcSettingsForPackage', () => {
  it('подписанный договор — значения на момент подписания, черновик — действующие сейчас', async () => {
    const { prisma } = makePrisma([
      row('p0', CEILINGS, EPOCH, { windowsWorkOrderMarkupPercent: 33 }),
      row('p1', CEILINGS, '2026-11-01T10:00:00.000Z', {
        windowsWorkOrderMarkupPercent: 35,
        ceilingsWorkOrderCornerPrice: 300,
      }),
    ]);

    const signedBefore = {
      kind: CEILINGS,
      status: CONCLUDED,
      formData: { contractConcludedAt: '2026-10-01T10:00:00.000Z' },
      createdAt: null,
    };
    const draft = { kind: CEILINGS, status: IN_PROGRESS, formData: {}, createdAt: null };

    await expect(resolveContractCalcSettingsForPackage(prisma, signedBefore, NOW)).resolves.toEqual(
      {
        windowsWorkOrderMarkupPercent: 33,
        ceilingsWorkOrderCornerPrice: null,
        repairWorkOrderMarkupPercent: null,
        repairWorkOrderTaxPercent: null,
        repairWorkStartMinPayPercent: 70,
      },
    );
    await expect(resolveContractCalcSettingsForPackage(prisma, draft, NOW)).resolves.toMatchObject({
      windowsWorkOrderMarkupPercent: 35,
      ceilingsWorkOrderCornerPrice: 300,
    });
  });
});

describe('listContractCalcSettingsHistory', () => {
  it('история направления — от новых к старым, с автором и моментом сохранения', async () => {
    const { prisma, findMany } = makePrisma([
      row('p0', CEILINGS, EPOCH, { windowsWorkOrderMarkupPercent: 33 }),
      row('p1', WINDOWS, EPOCH, { windowsWorkOrderMarkupPercent: 10 }),
      row('p2', CEILINGS, '2026-12-19T21:00:00.000Z', { windowsWorkOrderMarkupPercent: 40 }),
    ]);

    const history = await listContractCalcSettingsHistory(prisma, CEILINGS, NOW);

    expect(findMany).toHaveBeenCalledWith({
      where: { kind: CEILINGS },
      select: expect.objectContaining({
        id: true,
        createdAt: true,
        changedBy: { select: { firstName: true, lastName: true } },
      }),
    });
    expect(
      history.map((item) => [item.id, item.status, item.windowsWorkOrderMarkupPercent]),
    ).toEqual([
      ['p2', 'FUTURE', 40],
      ['p0', 'ACTIVE', 33],
    ]);
    expect(history[1]).toMatchObject({
      dateFrom: EPOCH,
      createdAt: NOW.toISOString(),
      changedByName: null,
    });
  });
});

describe('deleteScheduledContractCalcSettingsPeriod', () => {
  it('отменяет ещё не начавшийся период', async () => {
    const { prisma, rows } = makePrisma([
      row('p0', WINDOWS, EPOCH, { windowsWorkOrderMarkupPercent: 33 }),
      row('p1', WINDOWS, '2026-12-19T21:00:00.000Z', { windowsWorkOrderMarkupPercent: 40 }),
    ]);

    await expect(deleteScheduledContractCalcSettingsPeriod(prisma, 'p1', NOW)).resolves.toEqual({
      id: 'p1',
    });
    expect(rows.map((item) => item.id)).toEqual(['p0']);
  });

  it('действующий период не удаляется: настройки прошлых договоров не меняются', async () => {
    const { prisma, rows } = makePrisma([
      row('p0', WINDOWS, EPOCH, { windowsWorkOrderMarkupPercent: 33 }),
    ]);

    await expect(
      deleteScheduledContractCalcSettingsPeriod(prisma, 'p0', NOW),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(rows).toHaveLength(1);
  });

  it('несуществующий период — 404', async () => {
    const { prisma } = makePrisma([]);

    await expect(
      deleteScheduledContractCalcSettingsPeriod(prisma, 'missing', NOW),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
