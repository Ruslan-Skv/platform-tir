import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';

export type AdminBellPaymentLinkNotification = {
  id: string;
  kind: 'notified' | 'paid';
  kindLabel: string;
  paymentLinkId: string;
  packageId: string | null;
  title: string;
  message: string;
  href: string;
  occurredAt: string;
};

const KIND_LABELS: Record<AdminBellPaymentLinkNotification['kind'], string> = {
  notified: 'Заказчик сообщил об оплате',
  paid: 'Счёт оплачен онлайн',
};

@Injectable()
export class AdminBellPaymentLinkFeedService {
  constructor(private readonly prisma: PrismaService) {}

  async listForUser(userId: string, limit = 20): Promise<AdminBellPaymentLinkNotification[]> {
    const since = new Date();
    since.setDate(since.getDate() - 14);

    const rows = await this.prisma.paymentLinkBellEvent.findMany({
      where: {
        recipientId: userId,
        createdAt: { gte: since },
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(50, Math.max(1, limit)),
    });

    return rows.map((row) => {
      const kind = (
        ['notified', 'paid'].includes(row.kind) ? row.kind : 'notified'
      ) as AdminBellPaymentLinkNotification['kind'];
      return {
        id: row.id,
        kind,
        kindLabel: KIND_LABELS[kind],
        paymentLinkId: row.paymentLinkId,
        packageId: row.packageId,
        title: row.title,
        message: row.message,
        href: row.href,
        occurredAt: row.createdAt.toISOString(),
      };
    });
  }
}
