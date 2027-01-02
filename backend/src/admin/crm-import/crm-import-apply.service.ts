import { Injectable } from '@nestjs/common';
import { ContractDocumentPackageStatus } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';
import { CustomersService } from '../customers/customers.service';
import { CreateCustomerDto } from '../customers/dto/create-customer.dto';
import { MeasurementsCrudService } from '../measurements/measurements-crud.service';
import { CreateMeasurementDto } from '../measurements/dto/create-measurement.dto';
import { ContractDocumentPackagesService } from '../contract-document-packages/contract-document-packages.service';
import { buildPackageCustomerBlockFromCustomerRow } from '../contract-document-packages/customer-sync/customer-package-block.util';
import {
  formatIsoDate,
  phoneDigits,
  type ParsedContractRow,
  type ParsedCustomerRow,
  type ParsedMeasurementRow,
  type ParsedRow,
} from './crm-import-parse';
import { type CrmImportApplyRowResult, type CrmImportPreviewRow } from './crm-import.types';
import {
  type CustomerLite,
  type CustomerUpdatePatch,
  findCustomer,
  type Lookups,
  resolveDirection,
  resolveUser,
} from './crm-import-lookups';

/**
 * Применение строки импорта: клиент, замер или договор создаются теми же сервисами,
 * что и ручной ввод. Предпросмотр и журнал — CrmImportService.
 */
@Injectable()
export class CrmImportApplyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly customers: CustomersService,
    private readonly measurements: MeasurementsCrudService,
    private readonly packages: ContractDocumentPackagesService,
  ) {}

  async applyRow(
    source: ParsedRow,
    previewRow: CrmImportPreviewRow,
    lookups: Lookups,
    context: {
      existingCustomers: 'update' | 'skip';
      createCustomers: boolean;
      actorUserId: string;
      defaultManagerId: string | null;
    },
  ): Promise<CrmImportApplyRowResult> {
    if (source.kind === 'customers')
      return this.applyCustomerRow(source.record, previewRow, lookups, context);
    if (source.kind === 'measurements')
      return this.applyMeasurementRow(source.record, previewRow, lookups, context);
    return this.applyContractRow(source.record, previewRow, lookups, context);
  }

  private async applyCustomerRow(
    record: ParsedCustomerRow,
    previewRow: CrmImportPreviewRow,
    lookups: Lookups,
    context: { existingCustomers: 'update' | 'skip'; actorUserId: string },
  ): Promise<CrmImportApplyRowResult> {
    const found = findCustomer(lookups, record.phones, record.email);
    const manager = resolveUser(lookups, record.manager);
    const managerId = manager && manager !== 'ambiguous' ? manager.id : undefined;

    if (found) {
      if (context.existingCustomers === 'skip') {
        return {
          number: previewRow.number,
          status: 'skipped',
          message: 'Карточка уже существует',
          id: found.id,
        };
      }
      const dto = this.customerUpdateDto(found, record, managerId);
      if (!dto) {
        return {
          number: previewRow.number,
          status: 'skipped',
          message: 'Нечего дополнить в карточке',
          id: found.id,
        };
      }
      await this.customers.update(found.id, dto as never, context.actorUserId);
      this.indexCustomer(lookups, {
        ...found,
        phones: dto.phones ?? found.phones,
        email: dto.email ?? found.email,
      });
      return {
        number: previewRow.number,
        status: 'updated',
        message: 'Карточка дополнена',
        id: found.id,
      };
    }

    const dto = this.customerCreateDto(record, managerId);
    const created = await this.customers.create(dto as CreateCustomerDto, context.actorUserId);
    this.indexCustomer(lookups, {
      id: created.id,
      firstName: created.firstName,
      lastName: created.lastName,
      company: created.company,
      email: created.email,
      phone: created.phone,
      phones: created.phones,
      entityType: record.entityType,
      managerId: managerId ?? null,
      extendedProfile: dto.extendedProfile,
    });
    return {
      number: previewRow.number,
      status: 'created',
      message: 'Карточка создана',
      id: created.id,
      customerId: created.id,
    };
  }

  private indexCustomer(lookups: Lookups, customer: CustomerLite) {
    const phones =
      customer.phones.length > 0 ? customer.phones : customer.phone ? [customer.phone] : [];
    for (const phone of phones) {
      const digits = phoneDigits(phone);
      if (digits.length >= 10 && !lookups.customersByPhone.has(digits))
        lookups.customersByPhone.set(digits, customer);
    }
    if (customer.email) {
      const email = customer.email.trim().toLowerCase();
      if (!lookups.customersByEmail.has(email)) lookups.customersByEmail.set(email, customer);
    }
  }

  private customerCreateDto(
    record: ParsedCustomerRow,
    managerId: string | undefined,
  ): CreateCustomerDto {
    const extendedProfile: Record<string, unknown> = { type: record.entityType };
    const firstName = record.firstName;
    let lastName = record.lastName;
    if (record.entityType === 'PERSON') {
      Object.assign(extendedProfile, {
        lastName: record.lastName ?? '',
        firstName: record.firstName,
        patronymic: record.patronymic ?? '',
        fullName: [record.lastName, record.firstName, record.patronymic].filter(Boolean).join(' '),
      });
    } else {
      extendedProfile.organizationName = record.company || record.name;
      lastName = null;
    }
    if (record.address) extendedProfile.address = record.address;
    if (record.objectAddress) extendedProfile.objectAddresses = [record.objectAddress];
    if (record.inn) extendedProfile.inn = record.inn;
    if (record.ogrn) extendedProfile.ogrn = record.ogrn;

    return {
      firstName,
      lastName: lastName ?? undefined,
      phone: record.phones[0],
      phones: record.phones,
      email: record.email ?? undefined,
      company: record.company ?? undefined,
      entityType: record.entityType as CreateCustomerDto['entityType'],
      source: (record.source ?? 'OTHER') as CreateCustomerDto['source'],
      status: (record.status ?? undefined) as CreateCustomerDto['status'],
      stage: (record.stage ?? undefined) as CreateCustomerDto['stage'],
      dealValue: record.dealValue ?? undefined,
      notes: record.notes ?? undefined,
      managerId,
      extendedProfile,
    } as CreateCustomerDto;
  }

  /** Дополнить пустые поля существующей карточки; null — дополнять нечего. */
  private customerUpdateDto(
    found: CustomerLite,
    record: ParsedCustomerRow,
    managerId: string | undefined,
  ): CustomerUpdatePatch | null {
    const ext = (found.extendedProfile ?? {}) as Record<string, unknown>;
    const str = (key: string) => (typeof ext[key] === 'string' ? String(ext[key]).trim() : '');
    const dto: CustomerUpdatePatch = {};
    const existingPhones =
      found.phones.length > 0 ? found.phones : found.phone ? [found.phone] : [];
    const knownDigits = new Set(existingPhones.map(phoneDigits));
    const newPhones = record.phones.filter((phone) => !knownDigits.has(phoneDigits(phone)));
    if (newPhones.length > 0) {
      dto.phones = [...existingPhones, ...newPhones];
      dto.phone = existingPhones[0] ?? newPhones[0];
    }
    if (!found.email && record.email) dto.email = record.email;
    const extPatch: Record<string, unknown> = {};
    if (!str('address') && record.address) extPatch.address = record.address;
    if (!Array.isArray(ext.objectAddresses) && record.objectAddress)
      extPatch.objectAddresses = [record.objectAddress];
    if (!str('inn') && record.inn) extPatch.inn = record.inn;
    if (!str('ogrn') && record.ogrn) extPatch.ogrn = record.ogrn;
    if (
      record.entityType === 'PERSON' &&
      (!str('lastName') || !str('firstName') || !str('patronymic'))
    ) {
      if (!str('lastName') && record.lastName) extPatch.lastName = record.lastName;
      if (!str('firstName') && record.firstName) extPatch.firstName = record.firstName;
      if (!str('patronymic') && record.patronymic) extPatch.patronymic = record.patronymic;
    }
    if (Object.keys(extPatch).length > 0)
      dto.extendedProfile = { ...ext, ...extPatch, type: found.entityType ?? record.entityType };
    if (managerId && !found.managerId) dto.managerId = managerId;
    return Object.keys(dto).length > 0 ? dto : null;
  }

  /** Карточка клиента для замера/договора: существующая, иначе новая (по умолчанию). */
  private async ensureCustomer(
    lookups: Lookups,
    input: { phones: string[]; email: string | null; name: string; address: string | null },
    context: { createCustomers: boolean; actorUserId: string },
  ): Promise<{ id: string; created: boolean; customer: CustomerLite } | null> {
    const found = findCustomer(lookups, input.phones, input.email);
    if (found) return { id: found.id, created: false, customer: found };
    if (!context.createCustomers) return null;
    const parts = input.name.trim().split(/\s+/).filter(Boolean);
    const dto = this.customerCreateDto(
      {
        name: input.name,
        entityType: 'PERSON',
        firstName: parts.length > 1 ? parts.slice(1).join(' ') : (parts[0] ?? input.name),
        lastName: parts.length > 1 ? parts[0]! : null,
        patronymic: null,
        phones: input.phones,
        email: input.email,
        company: null,
        address: null,
        objectAddress: input.address,
        source: null,
        status: null,
        stage: null,
        dealValue: null,
        manager: null,
        inn: null,
        ogrn: null,
        notes: 'Карточка создана при импорте из Excel',
      },
      undefined,
    );
    const created = await this.customers.create(dto as CreateCustomerDto, context.actorUserId);
    const lite: CustomerLite = {
      id: created.id,
      firstName: created.firstName,
      lastName: created.lastName,
      company: created.company,
      email: created.email,
      phone: created.phone,
      phones: created.phones,
      entityType: 'PERSON',
      managerId: created.managerId ?? null,
      extendedProfile: dto.extendedProfile,
    };
    this.indexCustomer(lookups, lite);
    return { id: created.id, created: true, customer: lite };
  }

  private async applyMeasurementRow(
    record: ParsedMeasurementRow,
    previewRow: CrmImportPreviewRow,
    lookups: Lookups,
    context: { createCustomers: boolean; actorUserId: string; defaultManagerId: string | null },
  ): Promise<CrmImportApplyRowResult> {
    if (previewRow.status === 'existing' || previewRow.status === 'duplicate') {
      return {
        number: previewRow.number,
        status: 'skipped',
        message:
          previewRow.status === 'existing' ? 'Замер уже существует' : 'Замер повторяется в файле',
      };
    }
    const customer = await this.ensureCustomer(
      lookups,
      {
        phones: record.phone ? [record.phone] : [],
        email: null,
        name: record.customerName,
        address: record.address,
      },
      context,
    );
    const manager = resolveUser(lookups, record.manager);
    const managerId =
      manager && manager !== 'ambiguous'
        ? manager.id
        : (context.defaultManagerId ?? context.actorUserId);
    const surveyor = resolveUser(lookups, record.surveyor);
    const direction = resolveDirection(lookups, record.direction);

    const created = await this.measurements.create(
      {
        managerId,
        receptionDate: record.receptionDate!,
        executionDate: record.executionDate ?? undefined,
        surveyorId: surveyor && surveyor !== 'ambiguous' ? surveyor.id : undefined,
        directionId: direction?.id,
        customerName: record.customerName,
        customerAddress: record.address ?? undefined,
        customerPhone: record.phone ?? '',
        comments: record.comments ?? undefined,
        preferredTime: record.preferredTime ?? undefined,
        status: (record.status ?? 'NEW') as CreateMeasurementDto['status'],
        customerId: customer?.id,
      } as CreateMeasurementDto,
      context.actorUserId,
    );
    return {
      number: previewRow.number,
      status: 'created',
      message: customer?.created ? 'Замер создан, карточка клиента создана' : 'Замер создан',
      id: created.id,
      customerId: customer?.id,
    };
  }

  private async applyContractRow(
    record: ParsedContractRow,
    previewRow: CrmImportPreviewRow,
    lookups: Lookups,
    context: { createCustomers: boolean; actorUserId: string },
  ): Promise<CrmImportApplyRowResult> {
    if (previewRow.status === 'existing' || previewRow.status === 'duplicate') {
      return {
        number: previewRow.number,
        status: 'skipped',
        message:
          previewRow.status === 'existing'
            ? 'Договор с таким номером уже существует'
            : 'Номер договора повторяется в файле',
      };
    }
    if (!record.kind || record.amount == null) {
      return {
        number: previewRow.number,
        status: 'error',
        message: 'Не заполнено направление или сумма',
      };
    }
    const customer = await this.ensureCustomer(
      lookups,
      {
        phones: record.phone ? [record.phone] : [],
        email: record.email,
        name: record.customerName,
        address: record.address,
      },
      context,
    );
    const manager = resolveUser(lookups, record.manager);
    const responsibleManagerId =
      manager && manager !== 'ambiguous' ? manager.id : context.actorUserId;

    const object = await this.prisma.contractDocumentObject.create({
      data: {
        name: record.address?.trim() || record.customerName,
        customerName: record.customerName,
        address: record.address?.trim() || null,
        notes: record.comments?.trim() || null,
      },
    });

    const formData = {
      contract: {
        number: record.number ?? '',
        date: formatIsoDate(record.date) ?? '',
        totalAmount: String(record.amount),
        discountPercent: '',
        discountType: 'PERCENT',
      },
      customer: customer
        ? buildPackageCustomerBlockFromCustomerRow(customer.customer)
        : {
            fullName: record.customerName,
            phone: record.phone ?? '',
            phones: record.phone ? [record.phone] : [''],
            email: record.email ?? '',
          },
      object: { objectAddress: record.address ?? '', managerNote: record.comments ?? '' },
    };
    const created = await this.packages.create(
      { kind: record.kind, formData, responsibleManagerId },
      context.actorUserId,
    );
    const status = record.status ?? ContractDocumentPackageStatus.IN_PROGRESS;
    await this.prisma.contractDocumentPackage.update({
      where: { id: created.id },
      data: {
        documentObjectId: object.id,
        ...(status !== ContractDocumentPackageStatus.IN_PROGRESS && { status }),
        ...(status === ContractDocumentPackageStatus.CONTRACT_CONCLUDED && {
          formData: {
            ...formData,
            contractConcludedAt: record.date
              ? `${record.date}T00:00:00.000Z`
              : new Date().toISOString(),
          } as never,
        }),
      },
    });

    return {
      number: previewRow.number,
      status: 'created',
      message: customer?.created ? 'Договор создан, карточка клиента создана' : 'Договор создан',
      id: created.id,
      customerId: customer?.id,
    };
  }
}
