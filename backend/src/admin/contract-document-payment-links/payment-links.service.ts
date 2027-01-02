import { randomBytes } from 'crypto';

import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ContractDocumentPaymentLinkStatus, Prisma } from '@prisma/client';

import { ContractDocumentPackagePaymentsService } from '../contract-document-packages/payments/contract-document-package-payments.service';
import { PrismaService } from '../../database/prisma.service';
import {
  normalizePaymentQrs,
  signingSiteUrl,
} from '../../contract-document-signing/signing-session-dto';
import { CreatePaymentLinkDto } from './dto/payment-link.dto';
import {
  buildExecutorSnapshot,
  findExecutorProfile,
  normalizeExecutorSnapshot,
  type PaymentExecutorSnapshot,
  paymentQrsOfProfile,
  type PaymentQr,
} from './payment-link-executor-snapshot';
import { PaymentLinkNotifyService } from './payment-link-notify.service';

const DEFAULT_LINK_DAYS = 30;
const MAX_LINK_DAYS = 180;
const LINKS_PER_LIST = 30;

type Dict = Record<string, unknown>;

/** Картотека «Реквизиты» направления хранится в html-колонке как JSON { items: [...]}. */
function parseProfileItems(html: string | null | undefined): Dict[] {
  if (!html) return [];
  try {
    const parsed = JSON.parse(html) as { items?: unknown };
    return Array.isArray(parsed?.items) ? (parsed.items as Dict[]) : [];
  } catch {
    return [];
  }
}

function formDataOf(value: unknown): Dict {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Dict) : {};
}

function subDict(source: Dict, key: string): Dict | null {
  const value = source[key];
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Dict) : null;
}

function str(source: Dict | null | undefined, key: string): string {
  const value = source?.[key];
  return typeof value === 'string' ? value.trim() : '';
}

/** Статусы, в которых ссылка ещё ждёт оплаты. */
export function isAwaitingPayment(status: ContractDocumentPaymentLinkStatus): boolean {
  return (
    status === ContractDocumentPaymentLinkStatus.ACTIVE ||
    status === ContractDocumentPaymentLinkStatus.NOTIFIED
  );
}

/**
 * Платёжные ссылки (админ-поток): создание, список, отзыв, подтверждение оплаты
 * с записью в журнал оплат пакета. Публичная страница /pay/<token> —
 * ContractDocumentPaymentLinksPublicService.
 */
@Injectable()
export class ContractDocumentPaymentLinksService {
  private readonly logger = new Logger(ContractDocumentPaymentLinksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly payments: ContractDocumentPackagePaymentsService,
    private readonly notify: PaymentLinkNotifyService,
  ) {}

  buildPayUrl(token: string): string {
    return `${signingSiteUrl(this.config)}/pay/${token}`;
  }

  /** Картотека реквизитов направления пакета (пустая — берём «Ремонт», как свободные счета). */
  private async loadExecutorProfiles(kind: string): Promise<Dict[]> {
    const load = async (k: string) =>
      parseProfileItems(
        (
          await this.prisma.contractDocumentGlobalTemplate.findUnique({
            where: { kind_tab: { kind: k as never, tab: 'executor_profiles' } },
            select: { html: true },
          })
        )?.html,
      );
    try {
      const own = await load(kind);
      return own.length > 0 ? own : kind === 'REPAIR' ? [] : await load('REPAIR');
    } catch (err) {
      this.logger.warn(`Справочник реквизитов недоступен: ${(err as Error).message}`);
      return [];
    }
  }

  async create(dto: CreatePaymentLinkDto, actorId?: string) {
    if (!dto.packageId && !dto.invoiceId) {
      throw new BadRequestException('Укажите счёт или договор, по которому выставляется ссылка');
    }
    const invoice = dto.invoiceId
      ? await this.prisma.contractDocumentPaymentInvoice.findFirst({
          where: { id: dto.invoiceId, deletedAt: null },
          include: { package: { select: { id: true, kind: true } } },
        })
      : null;
    if (dto.invoiceId && !invoice) throw new NotFoundException('Счёт не найден');
    const packageId = dto.packageId ?? invoice?.packageId ?? null;
    const pkg = packageId
      ? await this.prisma.contractDocumentPackage.findFirst({
          where: { id: packageId, deletedAt: null },
        })
      : null;
    if (packageId && !pkg) throw new NotFoundException('Пакет документов не найден');

    const amount = new Prisma.Decimal(dto.amount ?? invoice?.amount ?? 0);
    if (amount.lte(0)) throw new BadRequestException('Укажите сумму');

    const form = formDataOf(pkg?.formData);
    const formExecutor = subDict(form, 'executor');
    const invoiceProfile =
      invoice?.executorProfile &&
      typeof invoice.executorProfile === 'object' &&
      !Array.isArray(invoice.executorProfile)
        ? (invoice.executorProfile as Dict)
        : null;
    const profiles = await this.loadExecutorProfiles(
      pkg?.kind ?? invoice?.package?.kind ?? 'REPAIR',
    );
    const profile = findExecutorProfile(profiles, {
      title: str(formExecutor, 'selectedProfileTitle') || str(invoiceProfile, 'title'),
      companyName: str(formExecutor, 'companyName') || str(invoiceProfile, 'companyName'),
      inn: str(formExecutor, 'inn') || str(invoiceProfile, 'inn'),
    });
    const paymentQrs: PaymentQr[] = dto.paymentQrs?.length
      ? normalizePaymentQrs(dto.paymentQrs)
      : paymentQrsOfProfile(profile ?? invoiceProfile);
    const executorSnapshot = buildExecutorSnapshot({
      formExecutor,
      invoiceExecutorProfile: invoiceProfile,
      profiles,
    });

    // Одна активная ссылка на цель: предыдущие активные отзываем
    const previousActive = await this.prisma.contractDocumentPaymentLink.findMany({
      where: {
        status: {
          in: [
            ContractDocumentPaymentLinkStatus.ACTIVE,
            ContractDocumentPaymentLinkStatus.NOTIFIED,
          ],
        },
        ...(invoice ? { invoiceId: invoice.id } : { packageId, invoiceId: null }),
      },
      select: { id: true },
    });
    if (previousActive.length > 0) {
      await this.prisma.contractDocumentPaymentLink.updateMany({
        where: { id: { in: previousActive.map((row) => row.id) } },
        data: { status: ContractDocumentPaymentLinkStatus.CANCELLED },
      });
    }

    const customerName =
      dto.customerName?.trim() ||
      invoice?.customerName?.trim() ||
      str(subDict(form, 'customer'), 'fullName');
    const days =
      Number.isFinite(dto.expiresInDays) && (dto.expiresInDays as number) > 0
        ? Math.min(MAX_LINK_DAYS, Math.floor(dto.expiresInDays as number))
        : DEFAULT_LINK_DAYS;
    const row = await this.prisma.contractDocumentPaymentLink.create({
      data: {
        invoiceId: invoice?.id ?? null,
        packageId,
        token: randomBytes(24).toString('base64url'),
        amount,
        purpose: (dto.purpose?.trim() || invoice?.basis?.trim() || pkg?.title || 'Оплата').slice(
          0,
          500,
        ),
        customerName: customerName ? customerName.slice(0, 200) : null,
        executorSnapshot: executorSnapshot as unknown as Prisma.InputJsonValue,
        paymentQrs: paymentQrs.length
          ? (paymentQrs as unknown as Prisma.InputJsonValue)
          : undefined,
        expiresAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000),
        createdById: actorId ?? null,
      },
    });
    return this.toAdminDto(row);
  }

  async list(query: { packageId?: string; invoiceId?: string }) {
    if (!query.packageId && !query.invoiceId) {
      throw new BadRequestException('Укажите packageId или invoiceId');
    }
    const rows = await this.prisma.contractDocumentPaymentLink.findMany({
      where: query.invoiceId ? { invoiceId: query.invoiceId } : { packageId: query.packageId },
      orderBy: { createdAt: 'desc' },
      take: LINKS_PER_LIST,
    });
    return rows.map((row) => this.toAdminDto(row));
  }

  private async findOrThrow(id: string) {
    const row = await this.prisma.contractDocumentPaymentLink.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Ссылка не найдена');
    if (isAwaitingPayment(row.status) && row.expiresAt && row.expiresAt.getTime() < Date.now()) {
      const expired = await this.prisma.contractDocumentPaymentLink.update({
        where: { id: row.id },
        data: { status: ContractDocumentPaymentLinkStatus.EXPIRED },
      });
      return expired;
    }
    return row;
  }

  async cancel(id: string) {
    const row = await this.findOrThrow(id);
    if (!isAwaitingPayment(row.status)) {
      throw new BadRequestException('Ссылка уже завершена — отозвать нельзя');
    }
    return this.toAdminDto(
      await this.prisma.contractDocumentPaymentLink.update({
        where: { id: row.id },
        data: { status: ContractDocumentPaymentLinkStatus.CANCELLED },
      }),
    );
  }

  /** Заказчик передумал / нажал случайно — возврат в «активна». */
  async dismissNotification(id: string) {
    const row = await this.findOrThrow(id);
    if (row.status !== ContractDocumentPaymentLinkStatus.NOTIFIED) {
      throw new BadRequestException('Ссылка не в статусе «заказчик сообщил об оплате»');
    }
    return this.toAdminDto(
      await this.prisma.contractDocumentPaymentLink.update({
        where: { id: row.id },
        data: {
          status: ContractDocumentPaymentLinkStatus.ACTIVE,
          notifiedAt: null,
          notifierName: null,
          notifierComment: null,
        },
      }),
    );
  }

  /**
   * Оплата подтверждена: запись в журнал оплат пакета (или только статус, если пакета нет),
   * ссылка — в «оплачена». Для оплаченной онлайн ссылки без записи в журнале — дополняет журнал.
   */
  async confirm(
    id: string,
    dto: { paymentDate?: string; paymentForm?: string; paymentType?: string },
    actorId?: string,
  ) {
    const row = await this.findOrThrow(id);
    const canRecord =
      isAwaitingPayment(row.status) ||
      (row.status === ContractDocumentPaymentLinkStatus.PAID && !row.paymentId);
    if (!canRecord) {
      throw new BadRequestException('Оплата по этой ссылке уже проведена');
    }
    let paymentId = row.paymentId;
    if (row.packageId && !paymentId) {
      const invoice = row.invoiceId
        ? await this.prisma.contractDocumentPaymentInvoice.findUnique({
            where: { id: row.invoiceId },
            select: { paymentType: true, addendumNumber: true },
          })
        : null;
      const paymentType = (dto.paymentType ?? invoice?.paymentType ?? 'ADVANCE') as never;
      const created = await this.payments.create(
        row.packageId,
        {
          paymentDate:
            dto.paymentDate ??
            row.notifiedAt?.toISOString().slice(0, 10) ??
            new Date().toISOString().slice(0, 10),
          amount: Number(row.amount.toFixed(2)),
          paymentForm: (dto.paymentForm ?? 'INVOICE') as never,
          paymentType,
          ...(paymentType === ('AMENDMENT' as never) && invoice?.addendumNumber
            ? { addendumNumber: invoice.addendumNumber }
            : {}),
          basis: row.purpose,
          notes: 'По платёжной ссылке',
          acceptedByUserId: actorId,
        } as never,
        actorId,
      );
      paymentId = created.id;
    }
    const updated = await this.prisma.contractDocumentPaymentLink.update({
      where: { id: row.id },
      data: {
        status: ContractDocumentPaymentLinkStatus.PAID,
        paidAt: row.paidAt ?? row.notifiedAt ?? new Date(),
        confirmedAt: new Date(),
        confirmedById: actorId ?? null,
        ...(paymentId ? { paymentId } : {}),
      },
    });
    return this.toAdminDto(updated);
  }

  /** Оплата прошла онлайн (вебхук ЮKassa): статус «оплачена», запись в журнале — за менеджером. */
  async markPaidOnline(linkId: string, providerPaymentId: string, paidAt: Date | null) {
    const updated = await this.prisma.contractDocumentPaymentLink.update({
      where: { id: linkId },
      data: {
        status: ContractDocumentPaymentLinkStatus.PAID,
        paidAt: paidAt ?? new Date(),
        providerPaymentId,
      },
    });
    this.notify.onEvent('paid', updated);
    return updated;
  }

  private toAdminDto(row: Prisma.ContractDocumentPaymentLinkGetPayload<Record<string, never>>) {
    return {
      id: row.id,
      invoiceId: row.invoiceId,
      packageId: row.packageId,
      token: row.token,
      payUrl: this.buildPayUrl(row.token),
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
      notifierName: row.notifierName,
      notifierComment: row.notifierComment,
      paidAt: row.paidAt?.toISOString() ?? null,
      paymentId: row.paymentId,
      confirmedAt: row.confirmedAt?.toISOString() ?? null,
      onlinePaid: Boolean(row.providerPaymentId),
      createdAt: row.createdAt.toISOString(),
    };
  }
}

export type PaymentLinkAdminItem = ReturnType<ContractDocumentPaymentLinksService['toAdminDto']>;
export type { PaymentExecutorSnapshot };
