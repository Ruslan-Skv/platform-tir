import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ContractDocumentPaymentLinkStatus, Prisma } from '@prisma/client';

import { ContractDocumentPackagePaymentsService } from '../contract-document-packages/payments/contract-document-package-payments.service';
import { PrismaService } from '../../database/prisma.service';
import { PaymentLinkNotifyService } from './payment-link-notify.service';
import { ContractDocumentPaymentLinksPublicService } from './payment-links-public.service';
import { ContractDocumentPaymentLinksService } from './payment-links.service';
import { PaymentLinkYookassaService } from './payment-link-yookassa.service';

const TOKEN = 'tok_1';
const later = () => new Date(Date.now() + 24 * 60 * 60 * 1000);

function link(
  patch: Partial<Prisma.ContractDocumentPaymentLinkGetPayload<Record<string, never>>> = {},
) {
  return {
    id: 'link-1',
    invoiceId: 'inv-1',
    packageId: 'pkg-1',
    token: TOKEN,
    status: ContractDocumentPaymentLinkStatus.ACTIVE,
    amount: new Prisma.Decimal('125000.50'),
    purpose: 'Счёт № 12 к договору № 7',
    customerName: 'Иванов Иван',
    executorSnapshot: null,
    paymentQrs: [{ url: '/uploads/qr/sbp.png', title: 'СБП' }],
    expiresAt: later(),
    notifiedAt: null,
    notifierName: null,
    notifierComment: null,
    paidAt: null,
    paymentId: null,
    confirmedAt: null,
    confirmedById: null,
    providerPaymentId: null,
    createdById: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...patch,
  } as Prisma.ContractDocumentPaymentLinkGetPayload<Record<string, never>>;
}

describe('ContractDocumentPaymentLinksPublicService', () => {
  let findUnique: jest.Mock;
  let update: jest.Mock;
  let findFirst: jest.Mock;
  let markPaidOnline: jest.Mock;
  let onEvent: jest.Mock;
  let yookassa: { isConfigured: boolean; createPayment: jest.Mock; fetchPayment: jest.Mock };
  let service: ContractDocumentPaymentLinksPublicService;

  beforeEach(() => {
    update = jest.fn();
    findUnique = jest.fn().mockResolvedValue(link());
    findFirst = jest.fn().mockResolvedValue(link());
    markPaidOnline = jest.fn().mockResolvedValue(undefined);
    onEvent = jest.fn();
    yookassa = { isConfigured: false, createPayment: jest.fn(), fetchPayment: jest.fn() };
    service = new ContractDocumentPaymentLinksPublicService(
      {
        contractDocumentPaymentLink: { findUnique, update, findFirst },
      } as unknown as PrismaService,
      {
        buildPayUrl: (token: string) => `https://site.example/pay/${token}`,
        markPaidOnline,
      } as unknown as ContractDocumentPaymentLinksService,
      { onEvent } as unknown as PaymentLinkNotifyService,
      yookassa as unknown as PaymentLinkYookassaService,
    );
  });

  it('getPublic: активная ссылка — сумма строкой, QR, можно сообщить об оплате; без ЮKassa онлайн-оплаты нет', async () => {
    const result = await service.getPublic(TOKEN);
    expect(result).toMatchObject({
      status: 'ACTIVE',
      amount: '125000.50',
      purpose: 'Счёт № 12 к договору № 7',
      canNotify: true,
      onlinePayment: false,
    });
    expect(result.paymentQrs).toEqual([{ url: '/uploads/qr/sbp.png', title: 'СБП' }]);
    expect(result.executor.companyName).toBe('');
  });

  it('getPublic: истёкшая ссылка закрывается со статусом EXPIRED; отозванная — Forbidden', async () => {
    findUnique.mockResolvedValueOnce(link({ expiresAt: new Date(Date.now() - 1000) }));
    update.mockResolvedValueOnce(link({ status: ContractDocumentPaymentLinkStatus.EXPIRED }));
    const result = await service.getPublic(TOKEN);
    expect(result.status).toBe('EXPIRED');
    expect(result.canNotify).toBe(false);
    expect(update).toHaveBeenCalledWith({ where: { id: 'link-1' }, data: { status: 'EXPIRED' } });

    findUnique.mockResolvedValueOnce(link({ status: ContractDocumentPaymentLinkStatus.CANCELLED }));
    await expect(service.getPublic(TOKEN)).rejects.toBeInstanceOf(ForbiddenException);
    findUnique.mockResolvedValueOnce(null);
    await expect(service.getPublic(TOKEN)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('notify: подтверждение обязательно; ACTIVE → NOTIFIED с именем и комментарием; менеджера уведомляют', async () => {
    await expect(service.notify(TOKEN, { confirmed: false })).rejects.toBeInstanceOf(
      BadRequestException,
    );

    update.mockImplementation(async ({ data }) => link({ ...data }));
    findUnique.mockResolvedValueOnce(link()).mockResolvedValueOnce(link({ status: 'NOTIFIED' }));
    const result = await service.notify(TOKEN, {
      confirmed: true,
      name: '  Иванов Иван ',
      comment: '  Переводом, сегодня  ',
    });
    expect(update).toHaveBeenCalledWith({
      where: { id: 'link-1' },
      data: expect.objectContaining({
        status: 'NOTIFIED',
        notifierName: 'Иванов Иван',
        notifierComment: 'Переводом, сегодня',
      }),
    });
    expect(onEvent).toHaveBeenCalledWith(
      'notified',
      expect.objectContaining({ id: 'link-1' }),
      expect.objectContaining({
        notifierName: 'Иванов Иван',
        notifierComment: 'Переводом, сегодня',
      }),
    );
    expect(result.status).toBe('NOTIFIED');
  });

  it('notify: по завершённой ссылке нельзя', async () => {
    findUnique.mockResolvedValueOnce(link({ status: ContractDocumentPaymentLinkStatus.PAID }));
    await expect(service.notify(TOKEN, { confirmed: true })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('startOnline: без настройки ЮKassa — NotFound; с настройкой — платёж и ссылка на оплату', async () => {
    await expect(service.startOnline(TOKEN)).rejects.toBeInstanceOf(NotFoundException);
    yookassa.isConfigured = true;
    yookassa.createPayment.mockResolvedValue({
      paymentId: '2a1b-',
      confirmationUrl: 'https://yookassa.ru/pay/2a1b',
    });
    const result = await service.startOnline(TOKEN);
    expect(yookassa.createPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentLinkId: 'link-1',
        amount: '125000.50',
        returnUrl: 'https://site.example/pay/tok_1',
      }),
    );
    expect(update).toHaveBeenCalledWith({
      where: { id: 'link-1' },
      data: { providerPaymentId: '2a1b-' },
    });
    expect(result.confirmationUrl).toBe('https://yookassa.ru/pay/2a1b');
  });

  describe('вебхук ЮKassa', () => {
    it('успешный платёж: сверка суммы и метки → оплачен; дата — из ЮKassa', async () => {
      yookassa.fetchPayment.mockResolvedValue({
        id: '2a1b-',
        status: 'succeeded',
        paidAt: '2027-01-02T10:00:00.000Z',
        amount: { value: '125000.50', currency: 'RUB' },
        metadata: { paymentLinkId: 'link-1' },
      });
      const result = await service.handleYookassaWebhook({
        event: 'payment.succeeded',
        object: { id: '2a1b-' },
      });
      expect(findFirst).toHaveBeenCalledWith({ where: { id: 'link-1' } });
      expect(markPaidOnline).toHaveBeenCalledWith(
        'link-1',
        '2a1b-',
        new Date('2027-01-02T10:00:00.000Z'),
      );
      expect(result).toEqual({ paid: true });
    });

    it('сумма не совпала или ссылка чужая — игнорируется', async () => {
      yookassa.fetchPayment.mockResolvedValue({
        id: '2a1b-',
        status: 'succeeded',
        amount: { value: '1.00', currency: 'RUB' },
        metadata: { paymentLinkId: 'link-1' },
      });
      expect(await service.handleYookassaWebhook({ object: { id: '2a1b-' } })).toEqual({
        ignored: true,
        reason: 'amount_mismatch',
      });
      findFirst.mockResolvedValueOnce(null);
      expect(await service.handleYookassaWebhook({ object: { id: '2a1b-' } })).toEqual({
        ignored: true,
        reason: 'payment_link_not_found',
      });
      expect(markPaidOnline).not.toHaveBeenCalled();
    });

    it('повторный вебхук по оплаченной ссылке идемпотентен', async () => {
      findFirst.mockResolvedValueOnce(link({ status: ContractDocumentPaymentLinkStatus.PAID }));
      yookassa.fetchPayment.mockResolvedValue({
        id: '2a1b-',
        status: 'succeeded',
        amount: { value: '125000.50', currency: 'RUB' },
        metadata: { paymentLinkId: 'link-1' },
      });
      expect(await service.handleYookassaWebhook({ object: { id: '2a1b-' } })).toEqual({
        ignored: true,
        reason: 'already_paid',
      });
      expect(markPaidOnline).not.toHaveBeenCalled();
    });

    it('отмена платежа освобождает ссылку для повторной оплаты; неизвестный объект — BadRequest', async () => {
      findFirst.mockResolvedValueOnce(link({ providerPaymentId: '2a1b-' }));
      yookassa.fetchPayment.mockResolvedValue({
        id: '2a1b-',
        status: 'canceled',
        metadata: { paymentLinkId: 'link-1' },
      });
      expect(await service.handleYookassaWebhook({ object: { id: '2a1b-' } })).toEqual({
        canceled: true,
      });
      expect(update).toHaveBeenCalledWith({
        where: { id: 'link-1' },
        data: { providerPaymentId: null },
      });
      await expect(service.handleYookassaWebhook({})).rejects.toBeInstanceOf(BadRequestException);
    });

    it('ЮKassa недоступна — ошибка (5xx), чтобы повторил уведомление', async () => {
      yookassa.fetchPayment.mockResolvedValue(null);
      await expect(
        service.handleYookassaWebhook({ object: { id: '2a1b-' } }),
      ).rejects.toBeInstanceOf(Error);
    });
  });
});

describe('ContractDocumentPaymentLinksService (admin)', () => {
  let prisma: Record<string, jest.Mock>;
  let paymentsCreate: jest.Mock;
  let service: ContractDocumentPaymentLinksService;

  const invoice = {
    id: 'inv-1',
    packageId: 'pkg-1',
    amount: new Prisma.Decimal('125000.50'),
    basis: 'Счёт № 12 к договору № 7',
    customerName: 'Иванов Иван',
    paymentType: 'PREPAYMENT',
    addendumNumber: null,
    executorProfile: null,
    package: { id: 'pkg-1', kind: 'REPAIR' },
  };

  beforeEach(() => {
    prisma = {
      invoiceFindFirst: jest.fn(),
      findFirst: jest.fn().mockResolvedValue({
        id: 'pkg-1',
        kind: 'REPAIR',
        title: 'Договор № 7',
        formData: { customer: { fullName: 'Иванов Иван' } },
      }),
      findMany: jest.fn().mockResolvedValue([{ id: 'old-1' }]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      create: jest.fn().mockImplementation(async ({ data }) => link({ ...data })),
      findUnique: jest.fn().mockResolvedValue(link()),
      update: jest.fn().mockImplementation(async ({ data }) => link({ ...data })),
    };
    paymentsCreate = jest.fn().mockResolvedValue({ id: 'pay-1' });
    service = new ContractDocumentPaymentLinksService(
      {
        contractDocumentPaymentInvoice: {
          findFirst: prisma.invoiceFindFirst,
          findUnique: jest.fn().mockResolvedValue(invoice),
        },
        contractDocumentPaymentLink: {
          findMany: prisma.findMany,
          updateMany: prisma.updateMany,
          create: prisma.create,
          findUnique: prisma.findUnique,
          update: prisma.update,
        },
        contractDocumentGlobalTemplate: { findUnique: jest.fn().mockResolvedValue(null) },
        contractDocumentPackage: { findFirst: prisma.findFirst },
      } as unknown as PrismaService,
      { get: () => 'https://site.example/' } as never,
      { create: paymentsCreate } as unknown as ContractDocumentPackagePaymentsService,
      { onEvent: jest.fn() } as unknown as PaymentLinkNotifyService,
    );
  });

  it('create по счёту: сумма/основание/заказчик из счёта, предыдущая активная ссылка отзывается', async () => {
    prisma.invoiceFindFirst.mockResolvedValueOnce(invoice);
    const created = await service.create({ invoiceId: 'inv-1' });
    expect(prisma.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ invoiceId: 'inv-1' }) }),
    );
    expect(prisma.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['old-1'] } },
      data: { status: 'CANCELLED' },
    });
    expect(prisma.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        invoiceId: 'inv-1',
        packageId: 'pkg-1',
        amount: new Prisma.Decimal('125000.50'),
        purpose: 'Счёт № 12 к договору № 7',
        customerName: 'Иванов Иван',
      }),
    });
    expect(created.payUrl).toBe(`https://site.example/pay/${created.token}`);
    expect(created.status).toBe('ACTIVE');
    expect(created.onlinePaid).toBe(false);
  });

  it('create без счёта и договора — BadRequest; неизвестный счёт — NotFound', async () => {
    await expect(service.create({})).rejects.toBeInstanceOf(BadRequestException);
    prisma.invoiceFindFirst.mockResolvedValueOnce(null);
    await expect(service.create({ invoiceId: 'nope' })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('confirm: активная ссылка → запись в журнал оплат пакета и статус PAID', async () => {
    const result = await service.confirm('link-1', { paymentForm: 'QR' }, 'user-1');
    expect(paymentsCreate).toHaveBeenCalledWith(
      'pkg-1',
      expect.objectContaining({
        amount: 125000.5,
        paymentForm: 'QR',
        paymentType: 'PREPAYMENT',
        basis: 'Счёт № 12 к договору № 7',
        acceptedByUserId: 'user-1',
      }),
      'user-1',
    );
    expect(prisma.update).toHaveBeenCalledWith({
      where: { id: 'link-1' },
      data: expect.objectContaining({
        status: 'PAID',
        paymentId: 'pay-1',
        confirmedById: 'user-1',
      }),
    });
    expect(result.status).toBe('PAID');
  });

  it('confirm: повторно проведённую ссылку нельзя; отменённую — тоже', async () => {
    prisma.findUnique.mockResolvedValueOnce(
      link({ status: ContractDocumentPaymentLinkStatus.PAID, paymentId: 'pay-1' }),
    );
    await expect(service.confirm('link-1', {})).rejects.toBeInstanceOf(BadRequestException);
    prisma.findUnique.mockResolvedValueOnce(
      link({ status: ContractDocumentPaymentLinkStatus.CANCELLED }),
    );
    await expect(service.confirm('link-1', {})).rejects.toBeInstanceOf(BadRequestException);
    expect(paymentsCreate).not.toHaveBeenCalled();
  });

  it('cancel/dismiss/list: правила статусов', async () => {
    prisma.findUnique.mockResolvedValueOnce(
      link({ status: ContractDocumentPaymentLinkStatus.PAID }),
    );
    await expect(service.cancel('link-1')).rejects.toBeInstanceOf(BadRequestException);
    prisma.findUnique.mockResolvedValueOnce(link());
    await expect(service.dismissNotification('link-1')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.list({})).rejects.toBeInstanceOf(BadRequestException);
  });
});
