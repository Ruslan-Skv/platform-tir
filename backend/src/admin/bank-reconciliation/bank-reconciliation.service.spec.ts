import { BadRequestException } from '@nestjs/common';
import { BankEntryType, PaymentForm, Prisma } from '@prisma/client';

import type { PrismaService } from '../../database/prisma.service';
import { BankReconciliationService } from './bank-reconciliation.service';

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
  deletedAt?: Date | null;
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
    deletedAt: input.deletedAt ?? null,
    bankReconciliationLinks: [] as {
      amount: Prisma.Decimal;
      mismatchAmount: Prisma.Decimal | null;
    }[],
  };
}

type EntryInput = {
  id: string;
  date: string;
  type: BankEntryType;
  amount: number;
  fee?: number;
  counterparty?: string | null;
};

function entry(input: EntryInput) {
  return {
    id: input.id,
    entryDate: new Date(`${input.date}T00:00:00Z`),
    bank: 'SBER',
    entryType: input.type,
    amount: dec(input.amount),
    fee: dec(input.fee ?? 0),
    refund: dec(0),
    counterparty: input.counterparty ?? null,
    notes: null,
    createdBy: null,
    bankReconciliationLinks: [] as {
      amount: Prisma.Decimal;
      mismatchAmount: Prisma.Decimal | null;
    }[],
  };
}

/** Prisma с данными в памяти: where по оплатам применяется как в базе. */
function makePrisma(entries: ReturnType<typeof entry>[], movements: ReturnType<typeof movement>[]) {
  const upserts: Array<Record<string, unknown>> = [];
  const findEntries = jest.fn().mockResolvedValue(entries);
  const findMovements = jest.fn().mockImplementation(
    async ({
      where,
    }: {
      where: {
        id?: { in: string[] };
        paymentForm?: { in: string[] };
        /** Открытый период — без верхней границы. */
        paymentDate?: { gte: Date; lte?: Date };
      };
    }) =>
      movements
        .filter((m) => m.deletedAt === null)
        .filter((m) => (where.id ? where.id.in.includes(m.id) : true))
        .filter((m) => (where.paymentForm ? where.paymentForm.in.includes(m.paymentForm) : true))
        .filter(
          (m) =>
            !where.paymentDate ||
            (m.paymentDate >= where.paymentDate.gte &&
              (where.paymentDate.lte == null || m.paymentDate <= where.paymentDate.lte)),
        ),
  );
  const prisma = {
    contractDocumentGlobalTemplate: { findMany: jest.fn().mockResolvedValue([]) },
    bankEntry: {
      findMany: findEntries,
      findUnique: jest
        .fn()
        .mockImplementation(async ({ where }: { where: { id: string } }) =>
          entries.find((e) => e.id === where.id),
        ),
    },
    moneyMovement: { findMany: findMovements },
    bankReconciliationLink: {
      findMany: jest.fn().mockResolvedValue([]),
      upsert: jest.fn().mockImplementation(async (args: Record<string, unknown>) => {
        upserts.push(args);
        return {};
      }),
    },
  };
  return { prisma: prisma as unknown as PrismaService, upserts, findEntries, findMovements };
}

const PERIOD = { dateFrom: '2026-11-01', dateTo: '2026-11-30', lagDays: 3 };

describe('BankReconciliationService.preview', () => {
  it('оплата по счёту от организации сопоставляется, когда тип зачисления определён верно', async () => {
    const { prisma } = makePrisma(
      [
        entry({
          id: 'e1',
          date: '2026-11-12',
          type: 'INVOICE_PAYMENT',
          amount: 31608,
          counterparty: BANK_ORG,
        }),
      ],
      [
        movement({
          id: 'm1',
          date: '2026-11-12',
          amount: 25000,
          form: 'INVOICE',
          customer: DP_ORG,
        }),
        movement({ id: 'm2', date: '2026-11-12', amount: 6608, form: 'INVOICE', customer: DP_ORG }),
      ],
    );
    const result = await new BankReconciliationService(prisma).preview(PERIOD);

    expect(result.entries[0].status).toBe('unmatched');
    expect(result.entries[0].suggestion).toMatchObject({
      reason: 'day',
      crossType: false,
      amount: '31608.00',
    });
    expect(result.entries[0].suggestion?.movements.map((m) => m.id).sort()).toEqual(['m1', 'm2']);
    expect(result.entries[0].counterpartyMatchIds.sort()).toEqual(['m1', 'm2']);
    // Предложенные оплаты не попадают в «без поступления».
    expect(result.unmatchedPayments).toEqual([]);
    expect(result.totals.suggestedSum).toBe('31608.00');
  });

  it('неверно определённый тип зачисления не мешает: оплаты «по счёту» предлагаются по контрагенту', async () => {
    const { prisma } = makePrisma(
      [
        entry({
          id: 'e1',
          date: '2026-11-12',
          type: 'TERMINAL_QR',
          amount: 31608,
          counterparty: BANK_ORG,
        }),
      ],
      [
        movement({
          id: 'm1',
          date: '2026-11-12',
          amount: 25000,
          form: 'INVOICE',
          customer: DP_ORG,
        }),
        movement({ id: 'm2', date: '2026-11-12', amount: 6608, form: 'INVOICE', customer: DP_ORG }),
        // Оплата терминала того же дня — не должна привязаться к чужому зачислению.
        movement({
          id: 'm3',
          date: '2026-11-12',
          amount: 5000,
          form: 'TERMINAL',
          customer: 'Иванов Иван Иванович',
        }),
      ],
    );
    const result = await new BankReconciliationService(prisma).preview(PERIOD);

    expect(result.entries[0].suggestion).toMatchObject({
      reason: 'day',
      crossType: true,
      amount: '31608.00',
    });
    expect(result.entries[0].suggestion?.movements.map((m) => m.id).sort()).toEqual(['m1', 'm2']);
    // Оплата терминала осталась «без поступления» — ей нужно своё зачисление.
    expect(result.unmatchedPayments.map((p) => p.id)).toEqual(['m3']);
  });

  it('без совпавшего контрагента другой способ не предлагается, но оплаты доступны для ручной привязки', async () => {
    const { prisma } = makePrisma(
      [
        entry({
          id: 'e1',
          date: '2026-11-12',
          type: 'TERMINAL_QR',
          amount: 31608,
          counterparty: 'ООО "Другая компания"',
        }),
      ],
      [
        movement({
          id: 'm1',
          date: '2026-11-12',
          amount: 25000,
          form: 'INVOICE',
          customer: DP_ORG,
        }),
        movement({ id: 'm2', date: '2026-11-12', amount: 6608, form: 'INVOICE', customer: DP_ORG }),
      ],
    );
    const result = await new BankReconciliationService(prisma).preview(PERIOD);

    expect(result.entries[0].suggestion).toBeNull();
    expect(result.entries[0].counterpartyMatchIds).toEqual([]);
    expect(result.candidates.map((c) => c.id).sort()).toEqual(['m1', 'm2']);
    expect(result.unmatchedPayments.map((p) => p.id).sort()).toEqual(['m1', 'm2']);
  });

  it('кандидаты для ручной привязки включают оплаты до начала периода в пределах лага', async () => {
    const { prisma } = makePrisma(
      [
        entry({
          id: 'e1',
          date: '2026-11-01',
          type: 'TERMINAL_QR',
          amount: 5000,
          counterparty: null,
        }),
      ],
      [
        // Оплачено до начала периода — вне блока «без поступления», но доступно для привязки.
        movement({ id: 'm-lag', date: '2026-10-30', amount: 7000, form: 'TERMINAL' }),
        // Старше лага — в сверку не грузится вовсе.
        movement({ id: 'm-old', date: '2026-10-20', amount: 5000, form: 'TERMINAL' }),
      ],
    );
    const result = await new BankReconciliationService(prisma).preview(PERIOD);

    expect(result.entries[0].suggestion).toBeNull();
    expect(result.candidates.map((c) => c.id)).toEqual(['m-lag']);
    expect(result.unmatchedPayments).toEqual([]);
  });

  it('эквайринг сверяется с оплатами терминала и QR того же дня, как и раньше', async () => {
    const { prisma } = makePrisma(
      [
        entry({
          id: 'e1',
          date: '2026-11-12',
          type: 'TERMINAL_QR',
          amount: 63295.05,
          fee: 1704.95,
          counterparty: 'Сбербанк · эквайринг (мерчант №411000003152)',
        }),
      ],
      [
        movement({ id: 't1', date: '2026-11-12', amount: 63000, form: 'TERMINAL' }),
        movement({ id: 'q1', date: '2026-11-12', amount: 2000, form: 'QR' }),
        movement({ id: 'inv', date: '2026-11-12', amount: 65000, form: 'INVOICE' }),
      ],
    );
    const result = await new BankReconciliationService(prisma).preview(PERIOD);

    expect(result.entries[0].suggestion).toMatchObject({ reason: 'day', crossType: false });
    expect(result.entries[0].suggestion?.movements.map((m) => m.id).sort()).toEqual(['q1', 't1']);
    expect(result.unmatchedPayments.map((p) => p.id)).toEqual(['inv']);
  });
});

/** Сегодняшний день (YYYY-MM-DD) по московскому времени и смещение от него назад. */
const todayMoscow = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(new Date());
const daysAgo = (days: number) => {
  const d = new Date(`${todayMoscow()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
};

describe('BankReconciliationService.preview — окончание периода', () => {
  it('без даты окончания период открыт: ограничения по дате нет, лаг «в пути» считается от сегодняшнего дня', async () => {
    const dateFrom = daysAgo(15);
    const { prisma, findEntries, findMovements } = makePrisma(
      [],
      [
        // До начала периода, но в пределах лага: кандидат для привязки, не «оплата за период».
        movement({ id: 'm-before', date: daysAgo(16), amount: 500, form: 'TERMINAL' }),
        movement({ id: 'm-old', date: daysAgo(10), amount: 1000, form: 'TERMINAL' }),
        movement({ id: 'm-recent', date: daysAgo(1), amount: 2000, form: 'QR' }),
      ],
    );
    const result = await new BankReconciliationService(prisma).preview({ dateFrom, lagDays: 3 });

    expect(findEntries).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { entryDate: { gte: new Date(`${dateFrom}T00:00:00Z`) } },
      }),
    );
    expect(findMovements.mock.calls[0][0].where.paymentDate).toEqual({
      gte: new Date(`${daysAgo(19)}T00:00:00Z`),
    });
    expect(result.dateTo).toBeNull();
    expect(result.unmatchedPayments.map((p) => [p.id, p.inTransit])).toEqual([
      ['m-old', false],
      ['m-recent', true],
    ]);
    expect(result.candidates.map((c) => c.id)).toEqual(['m-before', 'm-old', 'm-recent']);
    expect(result.totals).toMatchObject({
      paymentsCount: 2,
      inTransitSum: '2000.00',
      unmatchedDpSum: '1000.00',
    });
  });

  it('в закрытом периоде лаг «в пути» считается от его конца', async () => {
    const { prisma } = makePrisma(
      [],
      [
        movement({ id: 'm-late', date: '2026-11-28', amount: 1000, form: 'TERMINAL' }),
        movement({ id: 'm-usual', date: '2026-11-20', amount: 2000, form: 'TERMINAL' }),
      ],
    );
    const result = await new BankReconciliationService(prisma).preview(PERIOD);

    expect(result.dateTo).toBe('2026-11-30');
    expect(result.unmatchedPayments.map((p) => [p.id, p.inTransit])).toEqual([
      ['m-usual', false],
      ['m-late', true],
    ]);
  });
});

describe('BankReconciliationService.createLinks', () => {
  const entryRow = () =>
    entry({
      id: 'e1',
      date: '2026-11-12',
      type: 'TERMINAL_QR',
      amount: 31608,
      counterparty: BANK_ORG,
    });
  const invoiceMovement = () =>
    movement({ id: 'm1', date: '2026-11-12', amount: 25000, form: 'INVOICE', customer: DP_ORG });

  it('разрешает привязать оплату «по счёту» к зачислению другого типа и предупреждает', async () => {
    const { prisma, upserts } = makePrisma([entryRow()], [invoiceMovement()]);
    const result = await new BankReconciliationService(prisma).createLinks({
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
    const result = await new BankReconciliationService(prisma).createLinks({
      bankEntryId: 'e1',
      items: [{ moneyMovementId: 'm1' }],
    });

    expect(result.warnings).toEqual([]);
  });

  it('наличные не привязываются к поступлению банка', async () => {
    const { prisma } = makePrisma(
      [entryRow()],
      [movement({ id: 'cash', date: '2026-11-12', amount: 25000, form: 'CASH' })],
    );
    await expect(
      new BankReconciliationService(prisma).createLinks({
        bankEntryId: 'e1',
        items: [{ moneyMovementId: 'cash' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
