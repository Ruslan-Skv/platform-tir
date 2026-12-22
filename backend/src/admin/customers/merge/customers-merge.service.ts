import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Customer, Prisma } from '@prisma/client';

import { PrismaService } from '../../../database/prisma.service';
import { ContractDocumentPackageEstimatePresetsService } from '../../contract-document-packages/contract-document-package-estimate-presets.service';
import { ContractDocumentPackageCustomerSyncService } from '../../contract-document-packages/customer-sync/contract-document-package-customer-sync.service';
import { resolveCustomerDisplayName } from '../customer-display.util';
import { parseLinkedCrmCustomerId } from '../customer-linked-packages.util';
import { type CustomerMergePlan, planCustomerMerge } from './customer-merge.util';
import {
  buildCustomerHistorySnapshot,
  computeCustomerHistoryChangedFields,
  customerRowAfterUpdate,
} from '../customer-history.util';

/** Действие в истории карточки: объединение с другой карточкой. */
export const CUSTOMER_HISTORY_ACTION_MERGE = 'MERGE';

/** Что перенесено с карточки-дубля на основную. */
export type CustomerMergeMoved = {
  /** Договоры-пакеты документов (привязка `formData._linkedCrmCustomerId`). */
  documentPackages: number;
  measurements: number;
  estimatePresets: number;
  /** Свободные счета (без договора). */
  invoices: number;
  deals: number;
  interactions: number;
  tasks: number;
};

export type CustomerMergeResult = {
  sourceId: string;
  targetId: string;
  moved: CustomerMergeMoved;
  /** Добавлено в основную карточку из дубля. */
  added: CustomerMergePlan['added'];
};

export type CustomerMergeParams = {
  /** Карточка-дубль: уходит в корзину с отметкой, куда объединена. */
  sourceId: string;
  /** Основная карточка: остаётся действующей, на неё переходят все связи дубля. */
  targetId: string;
  actorUserId?: string;
};

/** План объединения → данные `customer.update` (JSON-профиль — во входном типе Prisma). */
function toPrismaMergeData(plan: CustomerMergePlan): Prisma.CustomerUncheckedUpdateInput {
  return {
    ...(plan.data.email !== undefined ? { email: plan.data.email } : {}),
    ...(plan.data.phone !== undefined ? { phone: plan.data.phone } : {}),
    ...(plan.data.phones !== undefined ? { phones: plan.data.phones } : {}),
    ...(plan.data.extendedProfile !== undefined
      ? { extendedProfile: plan.data.extendedProfile as Prisma.InputJsonValue }
      : {}),
  };
}

/**
 * Объединение карточек-дублей заказчиков (только суперадмин): все связи дубля — договоры,
 * замеры, расчёты, счета, сделки, взаимодействия, задачи — переходят на основную карточку;
 * телефоны и адреса объектов дубля добавляются в основную; дубль помечается «объединена в …»
 * и уходит в корзину без возможности восстановления (восстановление вернуло бы пустый дубль).
 * Блок «Заказчик» обновляется только у договоров в работе — подписанные не меняются.
 */
@Injectable()
export class CustomersMergeService {
  private readonly logger = new Logger(CustomersMergeService.name);

  constructor(
    private prisma: PrismaService,
    private estimatePresets: ContractDocumentPackageEstimatePresetsService,
    private packageCustomerSync: ContractDocumentPackageCustomerSyncService,
  ) {}

  async merge(params: CustomerMergeParams): Promise<CustomerMergeResult> {
    const sourceId = params.sourceId.trim();
    const targetId = params.targetId.trim();
    if (!sourceId || !targetId) {
      throw new BadRequestException('Укажите обе карточки: дубль и основную.');
    }
    if (sourceId === targetId) {
      throw new BadRequestException('Нельзя объединить карточку с самой собой.');
    }

    const source = await this.prisma.customer.findUnique({ where: { id: sourceId } });
    if (!source) throw new NotFoundException('Карточка-дубль не найдена.');
    const target = await this.prisma.customer.findUnique({ where: { id: targetId } });
    if (!target) throw new NotFoundException('Основная карточка не найдена.');

    if (source.mergedIntoCustomerId) {
      throw new BadRequestException(
        'Эта карточка уже объединена с другой — все её связи перенесены, объединять нечего.',
      );
    }
    if (target.mergedIntoCustomerId) {
      throw new BadRequestException(
        'Основная карточка сама объединена с другой — выберите действующую карточку.',
      );
    }
    if (target.deletedAt) {
      throw new BadRequestException('Основная карточка в корзине — сначала восстановите её.');
    }

    // Расчёты лежат общим блобом вне карточек — перецепляем до транзакции (идемпотентно:
    // при сбойной транзакции повторное объединение спокойно повторит перенос).
    const estimatePresets = await this.estimatePresets.relinkCustomerInEstimatePresets(
      sourceId,
      targetId,
      resolveCustomerDisplayName(target),
    );

    const plan = planCustomerMerge(target, source);
    const actorUserId = params.actorUserId?.trim() || undefined;
    const now = new Date();

    const { moved, targetNext } = await this.prisma.$transaction(async (tx) => {
      const counts: CustomerMergeMoved = {
        documentPackages: 0,
        measurements: 0,
        estimatePresets,
        invoices: 0,
        deals: 0,
        interactions: 0,
        tasks: 0,
      };

      // Договоры: привязка к карточке — id в formData пакета (включая пакеты в корзине).
      const packages = await tx.contractDocumentPackage.findMany({
        where: { formData: { path: ['_linkedCrmCustomerId'], equals: sourceId } },
        select: { id: true, formData: true },
      });
      for (const pkg of packages) {
        if (parseLinkedCrmCustomerId(pkg.formData) !== sourceId) continue;
        const fd = pkg.formData as Record<string, unknown> | null;
        if (!fd || typeof fd !== 'object') continue;
        await tx.contractDocumentPackage.update({
          where: { id: pkg.id },
          data: {
            formData: { ...fd, _linkedCrmCustomerId: targetId } as Prisma.InputJsonValue,
          },
          select: { id: true },
        });
        counts.documentPackages += 1;
      }

      counts.measurements = (
        await tx.measurement.updateMany({
          where: { customerId: sourceId },
          data: { customerId: targetId },
        })
      ).count;
      counts.invoices = (
        await tx.contractDocumentPaymentInvoice.updateMany({
          where: { customerId: sourceId },
          data: { customerId: targetId },
        })
      ).count;
      counts.deals = (
        await tx.deal.updateMany({
          where: { customerId: sourceId },
          data: { customerId: targetId },
        })
      ).count;
      counts.interactions = (
        await tx.interaction.updateMany({
          where: { customerId: sourceId },
          data: { customerId: targetId },
        })
      ).count;
      counts.tasks = (
        await tx.task.updateMany({
          where: { customerId: sourceId },
          data: { customerId: targetId },
        })
      ).count;

      // Основная карточка: телефоны, e-mail и адреса объектов дубля.
      const targetData: Prisma.CustomerUncheckedUpdateInput = {
        ...toPrismaMergeData(plan),
        ...(actorUserId ? { updatedById: actorUserId } : {}),
      };
      const targetNext = await tx.customer.update({
        where: { id: targetId },
        data: targetData,
      });

      // Дубль: в корзину с отметкой, куда объединён. E-mail уникален — освобождаем,
      // если он перешёл на основную карточку.
      await tx.customer.update({
        where: { id: sourceId },
        data: {
          deletedAt: source.deletedAt ?? now,
          mergedIntoCustomerId: targetId,
          ...(plan.added.email ? { email: null } : {}),
          ...(actorUserId ? { updatedById: actorUserId } : {}),
        },
      });

      if (actorUserId) {
        await this.writeMergeHistory(tx, {
          target,
          targetNext,
          source,
          plan,
          counts,
          actorUserId,
        });
      }

      return { moved: counts, targetNext };
    });

    // Блок «Заказчик» договоров в работе — данные основной карточки; адрес объекта пакета
    // не трогаем (у перешедшего с дубля договора это адрес его объекта, а не первый адрес карточки).
    try {
      await this.packageCustomerSync.syncCustomerInPackages(targetNext, {
        keepObjectAddress: true,
      });
    } catch (err) {
      this.logger.warn(
        `Не удалось синхронизировать данные заказчика в пакетах документов после объединения (карточка ${targetId}): ${String(err)}`,
      );
    }

    return {
      sourceId,
      targetId,
      moved,
      added: plan.added,
    };
  }

  /**
   * История: в основной карточке — запись об объединении (что пришло с дубля и что изменилось
   * в полях), в дубле — его итоговый снимок, чтобы данные карточки остались доступны.
   */
  private async writeMergeHistory(
    tx: Prisma.TransactionClient,
    params: {
      target: Customer;
      targetNext: Customer;
      source: Customer;
      plan: CustomerMergePlan;
      counts: CustomerMergeMoved;
      actorUserId: string;
    },
  ): Promise<void> {
    const { target, targetNext, source, plan, counts, actorUserId } = params;

    const before = buildCustomerHistorySnapshot(target);
    const after = buildCustomerHistorySnapshot(
      customerRowAfterUpdate(target, {
        email: plan.data.email,
        phone: plan.data.phone,
        phones: plan.data.phones,
        extendedProfile: plan.data.extendedProfile,
      }),
    );
    const changedFields = computeCustomerHistoryChangedFields(before, after);

    await tx.customerHistory.create({
      data: {
        customerId: target.id,
        snapshot: {
          ...before,
          mergedFrom: {
            id: source.id,
            displayName: resolveCustomerDisplayName(source),
            moved: counts,
            added: plan.added,
          },
        } as Prisma.InputJsonValue,
        changedFields,
        action: CUSTOMER_HISTORY_ACTION_MERGE,
        changedById: actorUserId,
      },
    });

    await tx.customerHistory.create({
      data: {
        customerId: source.id,
        snapshot: {
          ...buildCustomerHistorySnapshot(source),
          mergedInto: { id: target.id, displayName: resolveCustomerDisplayName(targetNext) },
        } as Prisma.InputJsonValue,
        changedFields: [],
        action: CUSTOMER_HISTORY_ACTION_MERGE,
        changedById: actorUserId,
      },
    });
  }
}
