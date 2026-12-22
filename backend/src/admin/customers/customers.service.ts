import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { CreateInteractionDto } from './dto/create-interaction.dto';
import { Prisma } from '@prisma/client';
import {
  buildCustomerHistorySnapshot,
  computeCustomerHistoryChangedFields,
  customerRowAfterUpdate,
} from './customer-history.util';
import { CustomersDirectoryService } from './customers-directory.service';
import { CustomersCrmService } from './customers-crm.service';
import { CustomerDuplicateInput } from './customer-duplicates.util';
import { CustomersDuplicatesService } from './customers-duplicates.service';
import { collectCustomerDocLists } from './customer-doc-attribution.util';
import {
  buildDisplayContractList,
  findPackagesLinkedToCustomers,
} from './customer-linked-packages.util';
import { resolveCustomerDisplayName, resolveCustomerEntityType } from './customer-display.util';
import { ContractDocumentPackageEstimatePresetsService } from '../contract-document-packages/contract-document-package-estimate-presets.service';
import { ContractDocumentPackageCustomerSyncService } from '../contract-document-packages/customer-sync/contract-document-package-customer-sync.service';

function digitsPhone(s: string | null | undefined): string {
  return (s ?? '').replace(/\D/g, '');
}

const customerAuditUserSelect = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  role: true,
} as const;

const customerDetailInclude = {
  manager: { select: customerAuditUserSelect },
  createdBy: { select: customerAuditUserSelect },
  updatedBy: { select: customerAuditUserSelect },
} as const;

@Injectable()
export class CustomersService {
  private readonly logger = new Logger(CustomersService.name);

  constructor(
    private prisma: PrismaService,
    private directory: CustomersDirectoryService,
    private crm: CustomersCrmService,
    private duplicates: CustomersDuplicatesService,
    private estimatePresets: ContractDocumentPackageEstimatePresetsService,
    private packageCustomerSync: ContractDocumentPackageCustomerSyncService,
  ) {}

  private collectExistingPhones(customer: { phone: string | null; phones: string[] }): string[] {
    const list = (
      customer.phones?.length ? customer.phones : customer.phone ? [customer.phone] : []
    )
      .map((p) => p.trim())
      .filter(Boolean);
    const unique: string[] = [];
    for (const p of list) {
      if (!unique.some((x) => digitsPhone(x) === digitsPhone(p))) unique.push(p);
    }
    return unique;
  }

  private assertExistingPhonesPreserved(existingPhones: string[], nextPhones: string[]): void {
    for (const ep of existingPhones) {
      const epDigits = digitsPhone(ep);
      const found = nextPhones.some((p) => digitsPhone(p) === epDigits);
      if (!found) {
        throw new BadRequestException(
          'Нельзя удалять или изменять существующие номера телефона. Можно только добавить новый.',
        );
      }
    }
  }

  /** Нормализует телефоны: порядок как в `phones`, затем одиночный `phone` без дублей; `phone` в БД = первый номер. */
  private normalizeCustomerPhones(params: { phone?: string | null; phones?: string[] | null }): {
    phone: string | null;
    phones: string[];
  } {
    if (params.phone === null && params.phones === undefined) {
      return { phone: null, phones: [] };
    }
    const out: string[] = [];
    const add = (s: string | null | undefined) => {
      const t = (s ?? '').trim();
      if (t && !out.includes(t)) out.push(t);
    };
    if (params.phones != null) {
      for (const p of params.phones) add(p);
    }
    if (params.phone !== undefined && params.phone !== null) {
      add(params.phone);
    }
    return { phone: out[0] ?? null, phones: out };
  }

  /** Живые (не в корзине) карточки, совпадающие по телефону/email/ФИО+телефону. */
  findPotentialDuplicates(
    input: CustomerDuplicateInput,
    excludeId?: string,
  ): Promise<Awaited<ReturnType<CustomersDuplicatesService['findPotentialDuplicates']>>> {
    return this.duplicates.findPotentialDuplicates(input, excludeId);
  }

  async create(createCustomerDto: CreateCustomerDto, actorUserId?: string) {
    const {
      extendedProfile,
      dealValue,
      nextFollowUp,
      phone,
      phones,
      email,
      allowDuplicate,
      ...rest
    } = createCustomerDto;
    const emailResolved =
      email != null && String(email).trim() !== '' ? String(email).trim() : null;
    const { phone: primary, phones: list } = this.normalizeCustomerPhones({ phone, phones });

    await this.duplicates.assertNoDuplicates({
      phones: list,
      email: emailResolved,
      firstName: rest.firstName,
      lastName: rest.lastName,
      extendedProfile: extendedProfile ?? null,
      allowDuplicate,
    });
    const created = await this.prisma.customer.create({
      data: {
        ...rest,
        email: emailResolved,
        phone: primary,
        phones: list,
        dealValue: dealValue != null ? new Prisma.Decimal(dealValue) : null,
        nextFollowUp: nextFollowUp ? new Date(nextFollowUp) : null,
        extendedProfile:
          extendedProfile != null ? (extendedProfile as Prisma.InputJsonValue) : undefined,
        createdById: actorUserId ?? null,
        updatedById: actorUserId ?? null,
      },
      include: customerDetailInclude,
    });

    if (actorUserId) {
      const snap = buildCustomerHistorySnapshot(created);
      const changedFields = Object.keys(snap).filter((key) => {
        const v = snap[key];
        if (Array.isArray(v)) return v.length > 0;
        return v !== null && v !== undefined && String(v).trim() !== '';
      });
      await this.prisma.customerHistory.create({
        data: {
          customerId: created.id,
          snapshot: snap as Prisma.InputJsonValue,
          changedFields,
          action: 'CREATE',
          changedById: actorUserId,
        },
      });
    }

    return created;
  }

  async findAll(params?: {
    status?: string;
    stage?: string;
    managerId?: string;
    search?: string;
    /** PERSON | COMPANY | ENTREPRENEUR — колонка `entity_type` */
    entityType?: string;
    page?: number;
    limit?: number;
  }) {
    const { status, stage, managerId, search, entityType, page = 1, limit = 20 } = params || {};
    const skip = (page - 1) * limit;

    const where: Prisma.CustomerWhereInput = { deletedAt: null };

    if (status) {
      where.status = status as Prisma.EnumCustomerStatusFilter;
    }

    if (stage) {
      where.stage = stage as
        | 'NEW'
        | 'CONTACTED'
        | 'QUALIFIED'
        | 'PROPOSAL'
        | 'NEGOTIATION'
        | 'WON'
        | 'LOST';
    }

    if (managerId) {
      where.managerId = managerId;
    }

    if (entityType && ['PERSON', 'COMPANY', 'ENTREPRENEUR'].includes(entityType)) {
      where.entityType = entityType;
    }

    if (search) {
      const t = search.trim();
      where.OR = [
        { email: { contains: search, mode: 'insensitive' } },
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
        { company: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search } },
        { phones: { has: t } },
      ];
    }

    const [customers, total] = await Promise.all([
      this.prisma.customer.findMany({
        where,
        include: {
          manager: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
            },
          },
          _count: {
            select: {
              interactions: true,
              tasks: true,
              deals: true,
            },
          },
        },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.customer.count({ where }),
    ]);

    return {
      data: customers,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }
  private async assertCustomerExists(id: string, options?: { allowTrashed?: boolean }) {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    if (!customer) {
      throw new NotFoundException(`Customer with ID ${id} not found`);
    }
    if (!options?.allowTrashed && customer.deletedAt) {
      throw new NotFoundException('Карточка клиента находится в корзине');
    }
    return customer;
  }

  async findOne(id: string) {
    await this.assertCustomerExists(id);
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        ...customerDetailInclude,
        measurements: {
          select: {
            id: true,
            receptionDate: true,
            status: true,
            customerName: true,
          },
          orderBy: { receptionDate: 'desc' },
        },
      },
    });

    if (!customer) {
      throw new NotFoundException(`Customer with ID ${id} not found`);
    }

    // Привязанные замеры + непривязанные (customerId = null), сматченные
    // по телефону или полному ФИО — иначе последние навсегда скрыты из карточки.
    const { measurements: allMeasurements } = await collectCustomerDocLists(this.prisma, customer, {
      measurements: customer.measurements,
    });

    // Договоры из раздела «Договора» (ContractDocumentPackage): фронтенд пишет привязку
    // к карточке в formData._linkedCrmCustomerId.
    const packagesByCustomer = await findPackagesLinkedToCustomers(this.prisma, [customer.id]);
    const displayContracts = buildDisplayContractList(packagesByCustomer.get(customer.id) ?? []);

    // relations measurements остаётся в rest, но переопределяется ниже
    // объединённым списком (привязанные + сматченные).
    const { dealValue, lastContactAt, nextFollowUp, createdAt, updatedAt, ...rest } = customer;

    return {
      ...rest,
      dealValue: dealValue != null ? Number(dealValue) : null,
      createdAt: createdAt.toISOString(),
      updatedAt: updatedAt.toISOString(),
      lastContactAt: lastContactAt?.toISOString() ?? null,
      nextFollowUp: nextFollowUp?.toISOString() ?? null,
      contracts: displayContracts.map((c) => ({
        id: c.id,
        contractNumber: c.contractNumber,
        contractDate: c.contractDate.toISOString().slice(0, 10),
        totalAmount: c.totalAmount,
        paidAmount: c.paidAmount,
        remainingAmount: c.remainingAmount,
        documentPackageId: c.documentPackageId,
      })),
      measurements: allMeasurements.map((m) => ({
        id: m.id,
        receptionDate: m.receptionDate.toISOString().slice(0, 10),
        status: m.status,
        customerName: m.customerName,
      })),
    };
  }

  async update(id: string, updateCustomerDto: UpdateCustomerDto, actorUserId?: string) {
    const existing = await this.assertCustomerExists(id);
    const entityType = resolveCustomerEntityType(existing);
    const { extendedProfile, dealValue, nextFollowUp, phone, phones, allowDuplicate, ...rest } =
      updateCustomerDto;
    delete rest.firstName;
    delete rest.lastName;
    delete rest.company;
    delete rest.entityType;

    const data: Prisma.CustomerUpdateInput = {
      ...rest,
      ...(actorUserId ? { updatedById: actorUserId } : {}),
      dealValue:
        dealValue !== undefined
          ? dealValue != null
            ? new Prisma.Decimal(dealValue)
            : null
          : undefined,
      nextFollowUp:
        nextFollowUp !== undefined ? (nextFollowUp ? new Date(nextFollowUp) : null) : undefined,
    };

    if (extendedProfile !== undefined) {
      const ext0 = (existing.extendedProfile ?? {}) as Record<string, unknown>;
      const incoming = extendedProfile === null ? {} : (extendedProfile as Record<string, unknown>);
      const merged: Record<string, unknown> = { ...ext0, ...incoming, type: entityType };

      if (entityType === 'PERSON') {
        for (const key of ['lastName', 'firstName', 'patronymic'] as const) {
          const v = ext0[key];
          if (typeof v === 'string' && v.trim()) {
            merged[key] = v;
          }
        }
      } else {
        const org =
          (typeof ext0.organizationName === 'string' && ext0.organizationName.trim()) ||
          existing.company?.trim() ||
          '';
        if (org) merged.organizationName = org;
      }

      data.extendedProfile = merged as Prisma.InputJsonValue;
    }

    if (phone !== undefined || phones !== undefined) {
      const existingPhones = this.collectExistingPhones(existing);
      const { phone: primary, phones: list } = this.normalizeCustomerPhones({
        phone: phone !== undefined ? phone : undefined,
        phones: phones !== undefined ? phones : undefined,
      });
      this.assertExistingPhonesPreserved(existingPhones, list);
      data.phone = primary;
      data.phones = list;

      const nextEmail =
        updateCustomerDto.email !== undefined
          ? updateCustomerDto.email != null && String(updateCustomerDto.email).trim() !== ''
            ? String(updateCustomerDto.email).trim()
            : null
          : existing.email;
      await this.duplicates.assertNoDuplicates(
        {
          phones: list,
          email: nextEmail,
          firstName: existing.firstName,
          lastName: existing.lastName,
          extendedProfile:
            extendedProfile !== undefined
              ? (extendedProfile as Record<string, unknown>)
              : ((existing.extendedProfile ?? {}) as Record<string, unknown>),
          allowDuplicate,
        },
        id,
      );
    }

    if (actorUserId) {
      const snapshotBefore = buildCustomerHistorySnapshot(existing);
      const afterRow = customerRowAfterUpdate(existing, {
        email: data.email !== undefined ? (data.email as string | null) : undefined,
        phone: data.phone !== undefined ? (data.phone as string | null) : undefined,
        phones: data.phones !== undefined ? (data.phones as string[]) : undefined,
        notes: data.notes !== undefined ? (data.notes as string | null) : undefined,
        company: data.company !== undefined ? (data.company as string | null) : undefined,
        position: data.position !== undefined ? (data.position as string | null) : undefined,
        extendedProfile: data.extendedProfile !== undefined ? data.extendedProfile : undefined,
      });
      const snapshotAfter = buildCustomerHistorySnapshot(afterRow);
      const changedFields = computeCustomerHistoryChangedFields(snapshotBefore, snapshotAfter);
      if (changedFields.length > 0) {
        await this.prisma.customerHistory.create({
          data: {
            customerId: id,
            snapshot: snapshotBefore as Prisma.InputJsonValue,
            changedFields,
            action: 'UPDATE',
            changedById: actorUserId,
          },
        });
      }
    }

    const updated = await this.prisma.customer.update({
      where: { id },
      data,
      include: customerDetailInclude,
    });

    // Расчёты и пакеты документов хранят данные заказчика снимком; после правки
    // карточки подтягиваем актуальные данные, чтобы не переприкреплять вручную.
    try {
      await this.estimatePresets.syncCustomerNameInEstimatePresets(
        updated.id,
        resolveCustomerDisplayName(updated),
      );
    } catch (err) {
      this.logger.warn(
        `Не удалось синхронизировать имя заказчика в расчётах (карточка ${updated.id}): ${String(err)}`,
      );
    }
    try {
      await this.packageCustomerSync.syncCustomerInPackages(updated);
    } catch (err) {
      this.logger.warn(
        `Не удалось синхронизировать данные заказчика в пакетах документов (карточка ${updated.id}): ${String(err)}`,
      );
    }

    return updated;
  }

  getHistory(customerId: string) {
    return this.crm.getHistory(customerId);
  }

  async findTrash(params?: { search?: string; page?: number; limit?: number }) {
    const page = params?.page ?? 1;
    const limit = Math.min(Math.max(params?.limit ?? 25, 1), 100);
    const skip = (page - 1) * limit;

    const where: Prisma.CustomerWhereInput = { deletedAt: { not: null } };
    if (params?.search?.trim()) {
      const search = params.search.trim();
      const t = search;
      where.OR = [
        { email: { contains: search, mode: 'insensitive' } },
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
        { company: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search } },
        { phones: { has: t } },
      ];
    }

    const [customers, total] = await Promise.all([
      this.prisma.customer.findMany({
        where,
        include: {
          updatedBy: { select: customerAuditUserSelect },
          // Карточка-дубль после объединения: в какую карточку она объединена.
          mergedInto: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              company: true,
              entityType: true,
              extendedProfile: true,
            },
          },
        },
        orderBy: { deletedAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.customer.count({ where }),
    ]);

    const data = customers.map((c) => ({
      id: c.id,
      displayName: resolveCustomerDisplayName(c) || c.id,
      email: c.email,
      phone: c.phone ?? c.phones?.[0] ?? null,
      entityType: c.entityType ?? null,
      deletedAt: c.deletedAt!.toISOString(),
      deletedBy: c.updatedBy,
      mergedInto: c.mergedInto
        ? {
            id: c.mergedInto.id,
            displayName: resolveCustomerDisplayName(c.mergedInto) || c.mergedInto.id,
          }
        : null,
      /** Когда карточка объединена (строка дубля обновляется в этот момент). */
      mergedAt: c.mergedInto ? c.updatedAt.toISOString() : null,
    }));

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async moveToTrash(id: string, actorUserId?: string) {
    const existing = await this.assertCustomerExists(id);
    if (existing.deletedAt) {
      throw new BadRequestException('Карточка уже в корзине');
    }
    return this.prisma.customer.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        ...(actorUserId ? { updatedById: actorUserId } : {}),
      },
    });
  }

  async restoreFromTrash(id: string, actorUserId?: string) {
    const existing = await this.assertCustomerExists(id, { allowTrashed: true });
    if (!existing.deletedAt) {
      throw new BadRequestException('Карточка не в корзине');
    }
    // Связи дубля перенесены на основную карточку: восстановление вернуло бы пустую карточку,
    // хотя выглядит как отмена объединения.
    if (existing.mergedIntoCustomerId) {
      throw new BadRequestException(
        'Карточка объединена с другой: её договоры, замеры и расчёты перенесены на основную карточку. Восстановление создало бы пустой дубль, поэтому отключено.',
      );
    }
    return this.prisma.customer.update({
      where: { id },
      data: {
        deletedAt: null,
        ...(actorUserId ? { updatedById: actorUserId } : {}),
      },
    });
  }

  /** Количества связанных сущностей — для предупреждения перед удалением в корзину. */
  getLinksCount(id: string) {
    return this.duplicates.getLinksCount(id);
  }

  findClientDirectory(params?: Parameters<CustomersDirectoryService['findClientDirectory']>[0]) {
    return this.directory.findClientDirectory(params);
  }

  addInteraction(userId: string, createInteractionDto: CreateInteractionDto) {
    return this.crm.addInteraction(userId, createInteractionDto);
  }

  getInteractions(customerId: string, page = 1, limit = 20) {
    return this.crm.getInteractions(customerId, page, limit);
  }

  getFunnelStats(managerId?: string) {
    return this.crm.getFunnelStats(managerId);
  }

  getUpcomingFollowUps(managerId?: string, days = 7) {
    return this.crm.getUpcomingFollowUps(managerId, days);
  }

  assignManager(customerId: string, managerId: string) {
    return this.crm.assignManager(customerId, managerId);
  }
}
