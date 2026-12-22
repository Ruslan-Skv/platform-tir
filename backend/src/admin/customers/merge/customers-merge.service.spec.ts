import type { Customer } from '@prisma/client';
import { BadRequestException, NotFoundException } from '@nestjs/common';

import { CUSTOMER_HISTORY_ACTION_MERGE, CustomersMergeService } from './customers-merge.service';

const SOURCE_ID = 'cst_dup';
const TARGET_ID = 'cst_main';

function customerRow(id: string, partial: Partial<Customer> = {}): Customer {
  return {
    id,
    email: null,
    phone: '8(911)-060-11-57',
    phones: ['8(911)-060-11-57'],
    firstName: 'Дмитрий',
    lastName: 'Астапов',
    company: null,
    entityType: 'PERSON',
    extendedProfile: { objectAddresses: [] },
    deletedAt: null,
    mergedIntoCustomerId: null,
    createdAt: new Date('2026-09-25T10:00:00Z'),
    updatedAt: new Date('2026-09-30T10:00:00Z'),
    ...partial,
  } as Customer;
}

function makeTx() {
  return {
    contractDocumentPackage: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'pkg_1',
          formData: { _linkedCrmCustomerId: SOURCE_ID, contract: { number: '3741р-1' } },
        },
        {
          id: 'pkg_trashed',
          formData: { _linkedCrmCustomerId: SOURCE_ID, contract: { number: '000' } },
        },
      ]),
      update: jest.fn().mockResolvedValue({ id: 'pkg' }),
    },
    measurement: {
      updateMany: jest.fn().mockResolvedValue({ count: 2 }),
    },
    contractDocumentPaymentInvoice: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    deal: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    interaction: { updateMany: jest.fn().mockResolvedValue({ count: 3 }) },
    task: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    customer: {
      update: jest
        .fn()
        .mockImplementation(
          async (args: { where: { id: string }; data: Record<string, unknown> }) => ({
            ...customerRow(args.where.id),
            ...args.data,
          }),
        ),
    },
    customerHistory: {
      create: jest.fn().mockResolvedValue({}),
    },
  };
}

function makeService(tx = makeTx(), rows: Record<string, unknown> = {}) {
  const prisma = {
    customer: {
      findUnique: jest.fn().mockImplementation(async (args: { where: { id: string } }) => {
        if (args.where.id in rows) return rows[args.where.id];
        return customerRow(args.where.id);
      }),
    },
    $transaction: jest
      .fn()
      .mockImplementation(async (cb: (t: typeof tx) => Promise<unknown>) => cb(tx)),
  };
  const estimatePresets = {
    relinkCustomerInEstimatePresets: jest.fn().mockResolvedValue(2),
  };
  const packageCustomerSync = {
    syncCustomerInPackages: jest.fn().mockResolvedValue(1),
  };
  const service = new CustomersMergeService(
    prisma as never,
    estimatePresets as never,
    packageCustomerSync as never,
  );
  return { service, prisma, tx, estimatePresets, packageCustomerSync };
}

describe('CustomersMergeService.merge', () => {
  it('переносит все связи дубля на основную карточку и помечает дубль', async () => {
    const { service, tx, estimatePresets, packageCustomerSync } = makeService();

    const result = await service.merge({
      sourceId: SOURCE_ID,
      targetId: TARGET_ID,
      actorUserId: 'user_admin',
    });

    // Договоры (включая пакеты в корзине): в formData подменяется только id карточки.
    expect(tx.contractDocumentPackage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { formData: { path: ['_linkedCrmCustomerId'], equals: SOURCE_ID } },
      }),
    );
    expect(tx.contractDocumentPackage.update).toHaveBeenCalledTimes(2);
    expect(tx.contractDocumentPackage.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'pkg_1' },
        data: {
          formData: {
            _linkedCrmCustomerId: TARGET_ID,
            contract: { number: '3741р-1' },
          },
        },
      }),
    );

    expect(tx.measurement.updateMany).toHaveBeenCalledWith({
      where: { customerId: SOURCE_ID },
      data: { customerId: TARGET_ID },
    });
    expect(tx.contractDocumentPaymentInvoice.updateMany).toHaveBeenCalledWith({
      where: { customerId: SOURCE_ID },
      data: { customerId: TARGET_ID },
    });
    expect(tx.deal.updateMany).toHaveBeenCalledWith({
      where: { customerId: SOURCE_ID },
      data: { customerId: TARGET_ID },
    });
    expect(tx.interaction.updateMany).toHaveBeenCalledWith({
      where: { customerId: SOURCE_ID },
      data: { customerId: TARGET_ID },
    });
    expect(tx.task.updateMany).toHaveBeenCalledWith({
      where: { customerId: SOURCE_ID },
      data: { customerId: TARGET_ID },
    });
    expect(estimatePresets.relinkCustomerInEstimatePresets).toHaveBeenCalledWith(
      SOURCE_ID,
      TARGET_ID,
      'Астапов Дмитрий',
    );

    // Дубль: в корзину с отметкой, куда объединён.
    const sourceUpdate = tx.customer.update.mock.calls.find(
      (call) => call[0].where.id === SOURCE_ID,
    );
    expect(sourceUpdate[0].data).toEqual(
      expect.objectContaining({
        mergedIntoCustomerId: TARGET_ID,
        updatedById: 'user_admin',
      }),
    );
    expect((sourceUpdate[0].data as { deletedAt: Date }).deletedAt).toBeInstanceOf(Date);

    // Блок «Заказчик» договоров в работе — без подмены адреса объекта.
    expect(packageCustomerSync.syncCustomerInPackages).toHaveBeenCalledWith(
      expect.objectContaining({ id: TARGET_ID }),
      { keepObjectAddress: true },
    );

    expect(result).toEqual({
      sourceId: SOURCE_ID,
      targetId: TARGET_ID,
      moved: {
        documentPackages: 2,
        measurements: 2,
        estimatePresets: 2,
        invoices: 1,
        deals: 0,
        interactions: 3,
        tasks: 1,
      },
      added: { phones: [], objectAddresses: [], email: false },
    });
  });

  it('объединяет телефоны, адреса объектов и e-mail в основной карточке', async () => {
    const tx = makeTx();
    const source = customerRow(SOURCE_ID, {
      email: 'dup@b.ru',
      phones: ['8(911)-060-11-57', '8(900)-200-30-40'],
      extendedProfile: { objectAddresses: ['г.Мурманск Бабикова 12 кв 56'] },
    });
    const { service } = makeService(tx, { [SOURCE_ID]: source });

    const result = await service.merge({ sourceId: SOURCE_ID, targetId: TARGET_ID });

    const targetUpdate = tx.customer.update.mock.calls.find(
      (call) => call[0].where.id === TARGET_ID,
    );
    expect(targetUpdate[0].data).toEqual({
      phones: ['8(911)-060-11-57', '8(900)-200-30-40'],
      phone: '8(911)-060-11-57',
      email: 'dup@b.ru',
      extendedProfile: { objectAddresses: ['г.Мурманск Бабикова 12 кв 56'] },
    });
    // E-mail уникален: у дубля освобождается.
    const sourceUpdate = tx.customer.update.mock.calls.find(
      (call) => call[0].where.id === SOURCE_ID,
    );
    expect(sourceUpdate[0].data).toEqual(expect.objectContaining({ email: null }));
    expect(result.added).toEqual({
      phones: ['8(900)-200-30-40'],
      objectAddresses: ['г.Мурманск Бабикова 12 кв 56'],
      email: true,
    });
  });

  it('дубль уже был в корзине — дата удаления сохраняется', async () => {
    const deletedAt = new Date('2026-12-01T10:00:00Z');
    const { service, tx } = makeService(makeTx(), {
      [SOURCE_ID]: customerRow(SOURCE_ID, { deletedAt }),
    });

    await service.merge({ sourceId: SOURCE_ID, targetId: TARGET_ID });

    const sourceUpdate = tx.customer.update.mock.calls.find(
      (call) => call[0].where.id === SOURCE_ID,
    );
    expect((sourceUpdate[0].data as { deletedAt: Date }).deletedAt).toBe(deletedAt);
  });

  it('пишет историю объединения в обе карточки', async () => {
    const { service, tx } = makeService();

    await service.merge({ sourceId: SOURCE_ID, targetId: TARGET_ID, actorUserId: 'user_admin' });

    expect(tx.customerHistory.create).toHaveBeenCalledTimes(2);
    const [targetEntry, sourceEntry] = tx.customerHistory.create.mock.calls.map(
      (call) => call[0].data,
    );
    expect(targetEntry).toEqual(
      expect.objectContaining({
        customerId: TARGET_ID,
        action: CUSTOMER_HISTORY_ACTION_MERGE,
        changedById: 'user_admin',
      }),
    );
    expect(targetEntry.snapshot.mergedFrom).toEqual(
      expect.objectContaining({
        id: SOURCE_ID,
        displayName: 'Астапов Дмитрий',
        moved: expect.objectContaining({ documentPackages: 2, estimatePresets: 2 }),
      }),
    );
    expect(sourceEntry).toEqual(
      expect.objectContaining({
        customerId: SOURCE_ID,
        action: CUSTOMER_HISTORY_ACTION_MERGE,
      }),
    );
    expect(sourceEntry.snapshot.mergedInto).toEqual({
      id: TARGET_ID,
      displayName: 'Астапов Дмитрий',
    });
  });

  it('без автора не пишет историю', async () => {
    const { service, tx } = makeService();
    await service.merge({ sourceId: SOURCE_ID, targetId: TARGET_ID });
    expect(tx.customerHistory.create).not.toHaveBeenCalled();
  });

  it('отказывает, не трогая базу, когда карточки нельзя объединять', async () => {
    const cases: Array<{
      rows: Record<string, unknown>;
      params: { sourceId: string; targetId: string };
      error: typeof BadRequestException | typeof NotFoundException;
    }> = [
      {
        rows: {},
        params: { sourceId: TARGET_ID, targetId: TARGET_ID },
        error: BadRequestException,
      },
      {
        rows: { [SOURCE_ID]: customerRow(SOURCE_ID, { mergedIntoCustomerId: 'cst_other' }) },
        params: { sourceId: SOURCE_ID, targetId: TARGET_ID },
        error: BadRequestException,
      },
      {
        rows: { [TARGET_ID]: customerRow(TARGET_ID, { mergedIntoCustomerId: 'cst_other' }) },
        params: { sourceId: SOURCE_ID, targetId: TARGET_ID },
        error: BadRequestException,
      },
      {
        rows: { [TARGET_ID]: customerRow(TARGET_ID, { deletedAt: new Date() }) },
        params: { sourceId: SOURCE_ID, targetId: TARGET_ID },
        error: BadRequestException,
      },
      {
        rows: { [SOURCE_ID]: null },
        params: { sourceId: SOURCE_ID, targetId: TARGET_ID },
        error: NotFoundException,
      },
    ];

    for (const testCase of cases) {
      const { service, prisma, tx, estimatePresets } = makeService(makeTx(), testCase.rows);
      await expect(service.merge(testCase.params)).rejects.toBeInstanceOf(testCase.error);
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(tx.customer.update).not.toHaveBeenCalled();
      expect(estimatePresets.relinkCustomerInEstimatePresets).not.toHaveBeenCalled();
    }
  });
});
