import { Injectable, Logger } from '@nestjs/common';

import { AdminBellPushService } from '../../bell-push/admin-bell-push.service';
import { AdminNotificationSettingsReaderService } from '../../bell-push/admin-notification-settings-reader.service';
import { PrismaService } from '../../database/prisma.service';

export type PaymentLinkNotifyKind = 'notified' | 'paid';

const KIND_LABELS: Record<PaymentLinkNotifyKind, string> = {
  notified: 'Заказчик сообщил об оплате',
  paid: 'Счёт оплачен онлайн',
};

type LinkRef = {
  id: string;
  packageId: string | null;
  amount: { toFixed(digits: number): string };
  purpose: string;
  customerName: string | null;
};

/** Сумма для текста уведомления: 125 000 ₽. */
export function formatPaymentLinkAmount(amount: { toFixed(digits: number): string }): string {
  const number = Number(amount.toFixed(2));
  if (!Number.isFinite(number)) return '—';
  return `${number.toLocaleString('ru-RU', { maximumFractionDigits: 2 })} ₽`;
}

/** Уведомления о платёжных ссылках (колокольчик + push) сотрудникам с флагом «Платёжные ссылки». */
@Injectable()
export class PaymentLinkNotifyService {
  private readonly logger = new Logger(PaymentLinkNotifyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly adminBellPush: AdminBellPushService,
    private readonly settingsReader: AdminNotificationSettingsReaderService,
  ) {}

  onEvent(
    kind: PaymentLinkNotifyKind,
    link: LinkRef,
    details?: { notifierName?: string | null; notifierComment?: string | null },
  ): void {
    void this.notify(kind, link, details).catch((err) => {
      this.logger.warn(`Не удалось отправить уведомление по платёжной ссылке: ${String(err)}`);
    });
  }

  private buildMessage(
    kind: PaymentLinkNotifyKind,
    link: LinkRef,
    details?: { notifierName?: string | null; notifierComment?: string | null },
  ): string {
    const parts = [
      link.customerName?.trim() || 'Заказчик',
      link.purpose,
      formatPaymentLinkAmount(link.amount),
    ];
    if (kind === 'notified' && details?.notifierName) parts.push(`оплата: ${details.notifierName}`);
    if (kind === 'notified' && details?.notifierComment) {
      parts.push(`комментарий: ${details.notifierComment.slice(0, 120)}`);
    }
    return parts.join(' · ');
  }

  private async notify(
    kind: PaymentLinkNotifyKind,
    link: LinkRef,
    details?: { notifierName?: string | null; notifierComment?: string | null },
  ): Promise<void> {
    const title = KIND_LABELS[kind];
    const message = this.buildMessage(kind, link, details);
    const href = link.packageId
      ? `/admin/contract-documents/contracts/${link.packageId}`
      : '/admin/accounting/invoices';

    const recipients = await this.settingsReader.getUserIdsWithEventEnabled('notifyOnPaymentLinks');
    if (recipients.length === 0) return;

    await this.prisma.paymentLinkBellEvent.createMany({
      data: recipients.map((recipientId) => ({
        recipientId,
        paymentLinkId: link.id,
        packageId: link.packageId,
        kind,
        title,
        message,
        href,
      })),
    });

    await Promise.all(
      recipients.map((recipientId) =>
        this.adminBellPush.notifyUsers([recipientId], 'payment_link', {
          title,
          body: message,
          url: href,
          tag: `payment-link-${kind}-${link.id}-${recipientId}`,
        }),
      ),
    );
  }
}
