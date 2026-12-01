import { BadRequestException, NotFoundException } from '@nestjs/common';
import { BankEntryType, PaymentForm, Prisma } from '@prisma/client';

import type { PrismaService } from '../../database/prisma.service';
import { BankReconciliationLinksService } from './bank-reconciliation-links.service';

const dec = (value: number | string) => new Prisma.Decimal(value);

/** Контрагент из выписки (как пишет банк) и заказчик в ДП (как пишет менеджер). */
const BANK_ORG = 'ОБЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ "АГРОСТРОЙХОЛДИНГ"';
const DP_ORG = 'ООО "Агростройхолдинг"';

type MovementInput = {
  id: string;
  date: string;
  amount: number;
  form: PaymentForm;
  customer?: string | null;
};

function movement(input: MovementInput) {
  return {
    id: input.id,
    paymentDate: new Date(`${input.date}T00:00:00Z`),
    amount: dec(input.amount),
    paymentForm: input.form,
    customerName: input.customer ?? null,
    contractNumber: null,
    executorName: null,
    manager: null,
    deletedAt: null,
    bankReconciliationLinks: [] as {
      amount: Prisma.Decimal;
      mismatchAmount: Prisma.Decimal | null;
    }[],
  };
}

type EntryInput = { id: string; date: string; type: BankEntryType; amount: number };

function entry(input: EntryInput) {
  return {
    id: input.id,
    entryDate: new Date(`${input.date}T00:00:00Z`),
    bank: 'SBER',
    entryType: input.type,
    amount: dec(input.amount),
    fee: dec(0),
    refund: dec(0),
    counterparty: BANK_ORG,
    notes: null,
    createdBy: null,
    bankReconciliationLinks: [] as {
      amount: Prisma.Decimal;
      mismatchAmount: Prisma.Decimal | null;
    }[],
  };
}

/** Зачисление 31 608 ₽, отмеченное в банке как терминал, и его оплата «по счёту». */
const wrongTypeEntry = () =>
  entry({ id: 'e1', date: '2026-11-12', type: 'TERMINAL_QR', amount: 31608 });
const invoiceMovement = () =>
  movement({ id: 'm1', date: '2026-11-12', amount: 25000, form: 'INVOICE', customer: DP_ORG });

/** Prisma с данными в памяти: фиксирует upsert/delete/deleteMany связей. */
function makePrisma(entries: ReturnType<typeof entry>[], movements: ReturnType<typeof movement>[]) {
  const upserts: Array<Record<string, unknown>> = [];
  const deleted: Array<Record<string, unknown>> = [];
  const prisma = {
    bankEntry: {
      findUnique: jest
        .fn()
        .mockImplementation(async ({ where }: { where: { id: string } }) =>
          entries.find((e) => e.id === where.id),
        ),
    },
    moneyMovement: {
      findMany: jest
        .fn()
        .mockImplementation(async ({ where }: { where: { id: { in: string[] } } }) =>
          movements.filter((m) => where.id.in.includes(m.id)),
        ),
    },
    bankReconciliationLink: {
      findUnique: jest
        .fn()
        .mockImplementation(async ({ where }: { where: { id: string } }) =>
          where.id === 'link-1' ? { id: 'link-1' } : null,
        ),
      upsert: jest.fn().mockImplementation(async (args: Record<string, unknown>) => {
        upserts.push(args);
        return {};
      }),
      delete: jest.fn().mockImplementation(async (args: Record<string, unknown>) => {
        deleted.push(args);
        return {};
      }),
      deleteMany: jest.fn().mockResolvedValue({ count: 2 }),
    },
  };
  return {
    prisma: prisma as unknown as PrismaService,
    upserts,
    deleted,
    deleteMany: prisma.bankReconciliationLink.deleteMany,
  };
}

describe('BankReconciliationLinksService.createLinks', () => {
  it('разрешает привязать оплату «по счёту» к зачислению другого типа и предупреждает', async () => {
    const { prisma, upserts } = makePrisma([wrongTypeEntry()], [invoiceMovement()]);
    const result = await new BankReconciliationLinksService(prisma).createLinks({
      bankEntryId: 'e1',
      items: [{ moneyMovementId: 'm1' }],
    });

    expect(result.created).toBe(1);
    expect(upserts[0].create).toMatchObject({
      bankEntryId: 'e1',
      moneyMovementId: 'm1',
      amount: 25000,
    });
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain('«По счёту»');
    expect(result.warnings[0]).toContain('разделе «Банк»');
  });

  it('не предупреждает, когда способ оплаты совпадает с типом зачисления', async () => {
    const { prisma } = makePrisma(
      [entry({ id: 'e1', date: '2026-11-12', type: 'INVOICE_PAYMENT', amount: 31608 })],
      [invoiceMovement()],
    );
    const result = await new BankReconciliationLinksService(prisma).createLinks({
      bankEntryId: 'e1',
      items: [{ moneyMovementId: 'm1' }],
    });

    expect(result.warnings).toEqual([]);
  });

  it('наличные не привязываются к поступлению банка', async () => {
    const { prisma, upserts } = makePrisma(
      [wrongTypeEntry()],
      [movement({ id: 'cash', date: '2026-11-12', amount: 25000, form: 'CASH' })],
    );
    await expect(
      new BankReconciliationLinksService(prisma).createLinks({
        bankEntryId: 'e1',
        items: [{ moneyMovementId: 'cash' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(upserts).toEqual([]);
  });
});

describe('BankReconciliationLinksService — снятие фиксации', () => {
  it('снимает одну связь; отсутствующая связь — ошибка', async () => {
    const { prisma, deleted } = makePrisma([], []);
    const service = new BankReconciliationLinksService(prisma);

    await expect(service.removeLink('link-1')).resolves.toEqual({ deleted: true });
    expect(deleted).toEqual([{ where: { id: 'link-1' } }]);
    await expect(service.removeLink('missing')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('снимает всю фиксацию с поступления; неизвестное поступление — ошибка', async () => {
    const { prisma, deleteMany } = makePrisma([wrongTypeEntry()], []);
    const service = new BankReconciliationLinksService(prisma);

    await expect(service.removeAllLinks('e1')).resolves.toEqual({ deleted: 2 });
    expect(deleteMany).toHaveBeenCalledWith({ where: { bankEntryId: 'e1' } });
    await expect(service.removeAllLinks('missing')).rejects.toBeInstanceOf(NotFoundException);
    expect(deleteMany).toHaveBeenCalledTimes(1);
  });
});
