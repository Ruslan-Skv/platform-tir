import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ContractDocumentPaymentLinkStatus } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';
import { normalizePaymentQrs } from '../../contract-document-signing/signing-session-dto';
import { isAwaitingPayment } from './payment-links.service';
import { ContractDocumentPaymentLinksService } from './payment-links.service';
import { normalizeExecutorSnapshot } from './payment-link-executor-snapshot';
import { PaymentLinkNotifyService } from './payment-link-notify.service';
import { PaymentLinkYookassaService } from './payment-link-yookassa.service';

/**
 * Публичный поток платёжной ссылки (страница /pay/<token>): выдача данных заказчику,
 * «Я оплатил(а)», запуск онлайн-оплаты и обработка вебхука ЮKassa.
 * Создание/отзыв/подтверждение — админовый ContractDocumentPaymentLinksService.
 */
@Injectable()
export class ContractDocumentPaymentLinksPublicService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly admin: ContractDocumentPaymentLinksService,
    private readonly notifier: PaymentLinkNotifyService,
    private readonly yookassa: PaymentLinkYookassaService,
  ) {}

  private async getByTokenOrThrow(token: string) {
    const row = await this.prisma.contractDocumentPaymentLink.findUnique({ where: { token } });
    if (!row) throw new NotFoundException('Ссылка недействительна');
    if (isAwaitingPayment(row.status) && row.expiresAt && row.expiresAt.getTime() < Date.now()) {
      return this.prisma.contractDocumentPaymentLink.update({
        where: { id: row.id },
        data: { status: ContractDocumentPaymentLinkStatus.EXPIRED },
      });
    }
    if (row.status === ContractDocumentPaymentLinkStatus.CANCELLED) {
      throw new ForbiddenException('Ссылка отозвана');
    }
    return row;
  }

  async getPublic(token: string) {
    const row = await this.getByTokenOrThrow(token);
    const awaiting = isAwaitingPayment(row.status);
    return {
      status: row.status,
      amount: row.amount.toFixed(2),
      purpose: row.purpose,
      customerName: row.customerName,
      executor: normalizeExecutorSnapshot(row.executorSnapshot),
      paymentQrs: normalizePaymentQrs(
        Array.isArray(row.paymentQrs)
          ? (row.paymentQrs as Array<{ url: string; title?: string }>)
          : [],
      ),
      expiresAt: row.expiresAt?.toISOString() ?? null,
      notifiedAt: row.notifiedAt?.toISOString() ?? null,
      paidAt: row.paidAt?.toISOString() ?? null,
      canNotify: row.status === ContractDocumentPaymentLinkStatus.ACTIVE,
      onlinePayment: this.yookassa.isConfigured && awaiting,
    };
  }

  /** «Я оплатил(а)»: менеджер получает уведомление, оплата — на подтверждении. */
  async notify(token: string, input: { confirmed: boolean; name?: string; comment?: string }) {
    if (!input.confirmed) throw new BadRequestException('Подтвердите, что оплата совершена');
    const row = await this.getByTokenOrThrow(token);
    if (!isAwaitingPayment(row.status)) {
      throw new BadRequestException('Ссылка уже завершена');
    }
    const notifierName = input.name?.trim().slice(0, 200) || row.customerName || null;
    const updated = await this.prisma.contractDocumentPaymentLink.update({
      where: { id: row.id },
      data: {
        status: ContractDocumentPaymentLinkStatus.NOTIFIED,
        notifiedAt: new Date(),
        notifierName,
        notifierComment: input.comment?.trim().slice(0, 1000) || null,
      },
    });
    this.notifier.onEvent('notified', updated, {
      notifierName: updated.notifierName,
      notifierComment: updated.notifierComment,
    });
    return this.getPublic(token);
  }

  /** Онлайн-оплата: платёж в ЮKassa и страница для оплаты (redirect). */
  async startOnline(token: string) {
    if (!this.yookassa.isConfigured) {
      throw new NotFoundException('Онлайн-оплата недоступна — оплатите по реквизитам или QR');
    }
    const row = await this.getByTokenOrThrow(token);
    if (!isAwaitingPayment(row.status)) {
      throw new BadRequestException('Ссылка уже завершена');
    }
    const result = await this.yookassa.createPayment({
      paymentLinkId: row.id,
      amount: row.amount.toFixed(2),
      description: row.purpose,
      returnUrl: this.admin.buildPayUrl(token),
    });
    await this.prisma.contractDocumentPaymentLink.update({
      where: { id: row.id },
      data: { providerPaymentId: result.paymentId },
    });
    return { paymentId: result.paymentId, confirmationUrl: result.confirmationUrl };
  }

  /**
   * Вебхук ЮKassa: статус платежа проверяем через API (тело уведомления не доверяем),
   * затем сверяем сумму и метку ссылки. Повторные уведомления идемпотентны.
   */
  async handleYookassaWebhook(body: unknown) {
    const object = (body as { object?: { id?: unknown } } | null)?.object;
    const paymentId = typeof object?.id === 'string' ? object.id : '';
    if (!paymentId) throw new BadRequestException('Некорректное уведомление');
    const payment = await this.yookassa.fetchPayment(paymentId);
    if (!payment) throw new Error('Платёж ЮKassa недоступен'); // 5xx → ЮKassa повторит

    const linkIdFromMeta =
      typeof payment.metadata?.paymentLinkId === 'string' ? payment.metadata.paymentLinkId : null;
    const link = await this.prisma.contractDocumentPaymentLink.findFirst({
      where: linkIdFromMeta ? { id: linkIdFromMeta } : { providerPaymentId: paymentId },
    });
    if (!link || (link.providerPaymentId && link.providerPaymentId !== paymentId)) {
      return { ignored: true, reason: 'payment_link_not_found' };
    }
    if (payment.status === 'succeeded') {
      if (link.status === ContractDocumentPaymentLinkStatus.PAID)
        return { ignored: true, reason: 'already_paid' };
      if (
        payment.amount &&
        Math.abs(Number(payment.amount.value) - Number(link.amount.toFixed(2))) > 0.005
      ) {
        return { ignored: true, reason: 'amount_mismatch' };
      }
      await this.admin.markPaidOnline(
        link.id,
        paymentId,
        payment.paidAt ? new Date(payment.paidAt) : null,
      );
      return { paid: true };
    }
    if (payment.status === 'canceled') {
      // Заказчик отказался — ссылка остаётся активной, можно попробовать снова
      await this.prisma.contractDocumentPaymentLink.update({
        where: { id: link.id },
        data: { providerPaymentId: null },
      });
      return { canceled: true };
    }
    return { ignored: true, reason: `status_${payment.status}` };
  }
}
