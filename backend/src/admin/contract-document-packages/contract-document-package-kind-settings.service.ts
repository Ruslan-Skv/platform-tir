import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ContractDocumentPackageKind, ContractDocumentPackageStatus, Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';
import {
  applyContractCalcSettingsFrom,
  deleteScheduledContractCalcSettingsPeriod,
  getContractCalcSettingsView,
  loadContractCalcSettingsResolver,
} from './calc-settings/contract-calc-settings.service';
import {
  type ContractCalcSettingsHistoryItem,
  contractCalcSettingsAnchor,
} from './calc-settings/contract-calc-settings.resolver';
import {
  ApplyRepairWorkPeriodToAllDto,
  SetRepairContractSettingsDto,
} from './dto/settings/set-repair-settings.dto';
import { SetRepairWorkOrderSettingsDto } from './dto/settings/set-repair-work-order-settings.dto';
import { SetDoorsContractSettingsDto } from './dto/settings/set-doors-settings.dto';
import { SetWindowsWorkOrderMarkupDto } from './dto/settings/set-windows-work-order-markup.dto';
import { SetWindowsContractSettingsDto } from './dto/settings/set-windows-settings.dto';
import {
  DEFAULT_REPAIR_CONTRACT_WORK_PERIOD_DAYS,
  DEFAULT_WINDOWS_CONTRACT_WORK_PERIOD_DAYS,
  DEFAULT_WINDOWS_WORK_ORDER_MARKUP_PERCENT,
  isWorkPeriodManualInFormData,
  setWorkPeriodInFormData,
} from './repair-contract-work-period';

type DoorsSupplierRecord = {
  id: string;
  legalName: string;
  commercialName: string | null;
  isActive: boolean;
};

/** Реквизиты поставщика, которые нужны для списка спецификации (без карточки целиком). */
const DOORS_SUPPLIER_SELECT = {
  id: true,
  legalName: true,
  commercialName: true,
  isActive: true,
} satisfies Prisma.SupplierSelect;

/** Название поставщика как в разделе «Поставщики»: коммерческое, иначе юридическое. */
function doorsSupplierTitle(supplier: DoorsSupplierRecord): string {
  return supplier.commercialName?.trim() || supplier.legalName;
}

/** По названию, как в разделе «Поставщики». */
function sortDoorsSuppliers(suppliers: DoorsSupplierRecord[]): DoorsSupplierRecord[] {
  return suppliers
    .slice()
    .sort(
      (a, b) =>
        doorsSupplierTitle(a).localeCompare(doorsSupplierTitle(b), 'ru') ||
        a.legalName.localeCompare(b.legalName, 'ru'),
    );
}

/**
 * Настройки договоров по направлениям. Срок договора и поставщики спецификации — общие
 * значения («применить ко всем» пропускает подписанные договоры). Наценка и налог заказ-наряда,
 * цена угла и порог оплаты Акта начала работ влияют на расчёты по договору, поэтому хранятся
 * периодами с моментом начала действия: подписанный договор считается по значениям на момент
 * подписания, и смена настроек не меняет заключённые договоры, оплаты и зарплаты. Значения
 * для конкретного договора вне этого сервиса — `loadContractCalcSettingsResolver(prisma)
 * .forPackage(pkg)` из calc-settings.
 */
@Injectable()
export class ContractDocumentPackageKindSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  private fallbackWorkPeriodDays(kind: ContractDocumentPackageKind): number {
    return kind === ContractDocumentPackageKind.WINDOWS ||
      kind === ContractDocumentPackageKind.DOORS ||
      kind === ContractDocumentPackageKind.BLINDS ||
      kind === ContractDocumentPackageKind.CEILINGS
      ? DEFAULT_WINDOWS_CONTRACT_WORK_PERIOD_DAYS
      : DEFAULT_REPAIR_CONTRACT_WORK_PERIOD_DAYS;
  }

  async resolveDefaultWorkPeriodDays(kind: ContractDocumentPackageKind): Promise<number> {
    const fallback = this.fallbackWorkPeriodDays(kind);
    const row = await this.prisma.contractDocumentRepairSettings.findUnique({
      where: { kind },
      select: { defaultWorkPeriodDays: true },
    });
    const days = row?.defaultWorkPeriodDays ?? fallback;
    return Number.isFinite(days) && days >= 1 ? Math.trunc(days) : fallback;
  }

  /** @deprecated Используйте {@link resolveDefaultWorkPeriodDays} */
  async resolveDefaultRepairWorkPeriodDays(): Promise<number> {
    return this.resolveDefaultWorkPeriodDays(ContractDocumentPackageKind.REPAIR);
  }

  private supportsWorkOrderMarkup(kind: ContractDocumentPackageKind): boolean {
    return (
      kind === ContractDocumentPackageKind.WINDOWS ||
      kind === ContractDocumentPackageKind.DOORS ||
      kind === ContractDocumentPackageKind.BLINDS ||
      kind === ContractDocumentPackageKind.CEILINGS
    );
  }

  async getWorkPeriodSettings(kind: ContractDocumentPackageKind) {
    const days = await this.resolveDefaultWorkPeriodDays(kind);
    const row = await this.prisma.contractDocumentRepairSettings.findUnique({
      where: { kind },
      select: { updatedAt: true },
    });
    if (!this.supportsWorkOrderMarkup(kind)) {
      return {
        kind,
        defaultWorkPeriodDays: days,
        updatedAt: row?.updatedAt?.toISOString() ?? null,
      };
    }
    // Наценка и цена угла — действующие сейчас: значения для новых (ещё не подписанных) договоров.
    const view = await getContractCalcSettingsView(this.prisma, kind);
    return {
      kind,
      defaultWorkPeriodDays: days,
      windowsWorkOrderMarkupPercent: view.values.windowsWorkOrderMarkupPercent,
      ...(kind === ContractDocumentPackageKind.CEILINGS
        ? { ceilingsWorkOrderCornerPrice: view.values.ceilingsWorkOrderCornerPrice }
        : {}),
      updatedAt: row?.updatedAt?.toISOString() ?? view.updatedAt,
    };
  }

  async getRepairSettings() {
    const base = await this.getWorkPeriodSettings(ContractDocumentPackageKind.REPAIR);
    const view = await getContractCalcSettingsView(this.prisma, ContractDocumentPackageKind.REPAIR);
    return {
      ...base,
      workOrderMarkupPercent: view.values.repairWorkOrderMarkupPercent,
      workOrderTaxPercent: view.values.repairWorkOrderTaxPercent,
      workStartMinPayPercent: view.values.repairWorkStartMinPayPercent,
      updatedAt: base.updatedAt ?? view.updatedAt,
      history: view.history,
    };
  }

  async getWindowsSettings() {
    return this.getWorkPeriodSettings(ContractDocumentPackageKind.WINDOWS);
  }

  async setWorkPeriodSettings(
    kind: ContractDocumentPackageKind,
    dto: SetRepairContractSettingsDto,
    updatedById?: string,
  ) {
    // Частичное обновление: незаданные поля сохраняют текущие значения.
    const existing = await this.prisma.contractDocumentRepairSettings.findUnique({
      where: { kind },
      select: { defaultWorkPeriodDays: true, updatedAt: true },
    });
    const nextDays =
      dto.defaultWorkPeriodDays ??
      existing?.defaultWorkPeriodDays ??
      this.fallbackWorkPeriodDays(kind);
    // Срок договора меняют только явные сохранения поля «срок».
    const row =
      dto.defaultWorkPeriodDays !== undefined
        ? await this.prisma.contractDocumentRepairSettings.upsert({
            where: { kind },
            create: {
              kind,
              defaultWorkPeriodDays: nextDays,
              updatedById: updatedById ?? null,
            },
            update: {
              defaultWorkPeriodDays: nextDays,
              updatedById: updatedById ?? null,
            },
            select: { defaultWorkPeriodDays: true, updatedAt: true },
          })
        : existing;
    if (kind !== ContractDocumentPackageKind.REPAIR) {
      return {
        kind,
        defaultWorkPeriodDays: row?.defaultWorkPeriodDays ?? nextDays,
        updatedAt: row?.updatedAt?.toISOString() ?? null,
      };
    }
    // Порог оплаты Акта начала работ — с момента; подписанные договоры остаются по прежнему.
    if (dto.workStartMinPayPercent !== undefined) {
      await applyContractCalcSettingsFrom(this.prisma, {
        kind,
        patch: { repairWorkStartMinPayPercent: dto.workStartMinPayPercent },
        applyFromDate: dto.applyFromDate,
        changedById: updatedById,
      });
    }
    const view = await getContractCalcSettingsView(this.prisma, kind);
    return {
      kind,
      defaultWorkPeriodDays: row?.defaultWorkPeriodDays ?? nextDays,
      workStartMinPayPercent: view.values.repairWorkStartMinPayPercent,
      updatedAt: row?.updatedAt?.toISOString() ?? view.updatedAt,
    };
  }

  async setRepairSettings(dto: SetRepairContractSettingsDto, updatedById?: string) {
    return this.setWorkPeriodSettings(ContractDocumentPackageKind.REPAIR, dto, updatedById);
  }

  async setWindowsSettings(dto: SetWindowsContractSettingsDto, updatedById?: string) {
    const kind = ContractDocumentPackageKind.WINDOWS;
    const fallbackDays = this.fallbackWorkPeriodDays(kind);
    const currentDays = await this.resolveDefaultWorkPeriodDays(kind);
    const row = await this.prisma.contractDocumentRepairSettings.upsert({
      where: { kind },
      create: {
        kind,
        defaultWorkPeriodDays: dto.defaultWorkPeriodDays ?? fallbackDays,
        updatedById: updatedById ?? null,
      },
      update: {
        ...(dto.defaultWorkPeriodDays !== undefined
          ? { defaultWorkPeriodDays: dto.defaultWorkPeriodDays }
          : {}),
        updatedById: updatedById ?? null,
      },
      select: { defaultWorkPeriodDays: true, updatedAt: true },
    });
    if (dto.windowsWorkOrderMarkupPercent !== undefined) {
      await applyContractCalcSettingsFrom(this.prisma, {
        kind,
        patch: { windowsWorkOrderMarkupPercent: dto.windowsWorkOrderMarkupPercent },
        applyFromDate: dto.applyFromDate,
        changedById: updatedById,
      });
    }
    const view = await getContractCalcSettingsView(this.prisma, kind);
    return {
      kind,
      defaultWorkPeriodDays: row.defaultWorkPeriodDays ?? currentDays,
      windowsWorkOrderMarkupPercent: view.values.windowsWorkOrderMarkupPercent,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async applyWorkPeriodToAllPackages(
    kind: ContractDocumentPackageKind,
    dto: ApplyRepairWorkPeriodToAllDto,
  ) {
    const packages = await this.prisma.contractDocumentPackage.findMany({
      where: {
        kind,
        deletedAt: null,
      },
      select: { id: true, formData: true, status: true },
    });
    let updated = 0;
    let skippedSigned = 0;
    let skippedManual = 0;
    for (const pkg of packages) {
      if (
        pkg.status === ContractDocumentPackageStatus.CONTRACT_CONCLUDED ||
        pkg.status === ContractDocumentPackageStatus.REFUSED
      ) {
        skippedSigned += 1;
        continue;
      }
      if (isWorkPeriodManualInFormData(pkg.formData)) {
        skippedManual += 1;
        continue;
      }
      const next = setWorkPeriodInFormData(pkg.formData, dto.workPeriodDays);
      await this.prisma.contractDocumentPackage.update({
        where: { id: pkg.id },
        data: { formData: next as Prisma.InputJsonValue },
      });
      updated += 1;
    }
    return {
      updated,
      skippedSigned,
      skippedManual,
      workPeriodDays: dto.workPeriodDays,
      kind,
    };
  }

  async applyRepairWorkPeriodToAllPackages(dto: ApplyRepairWorkPeriodToAllDto) {
    return this.applyWorkPeriodToAllPackages(ContractDocumentPackageKind.REPAIR, dto);
  }

  async applyWindowsWorkPeriodToAllPackages(dto: ApplyRepairWorkPeriodToAllDto) {
    return this.applyWorkPeriodToAllPackages(ContractDocumentPackageKind.WINDOWS, dto);
  }

  /** Наценка заказ-наряда, действующая сейчас (для новых договоров); значение договора — на момент подписания. */
  async resolveWorkOrderMarkupPercent(kind: ContractDocumentPackageKind): Promise<number> {
    if (!this.supportsWorkOrderMarkup(kind)) {
      return DEFAULT_WINDOWS_WORK_ORDER_MARKUP_PERCENT;
    }
    const resolver = await loadContractCalcSettingsResolver(this.prisma);
    return resolver.at(kind, new Date()).windowsWorkOrderMarkupPercent;
  }

  /** @deprecated Используйте {@link resolveWorkOrderMarkupPercent} */
  async resolveWindowsWorkOrderMarkupPercent(): Promise<number> {
    return this.resolveWorkOrderMarkupPercent(ContractDocumentPackageKind.WINDOWS);
  }

  async getWorkOrderMarkupSettings(kind: ContractDocumentPackageKind) {
    if (!this.supportsWorkOrderMarkup(kind)) {
      throw new BadRequestException(
        `Наценка заказ-наряда не поддерживается для направления ${kind}`,
      );
    }
    const view = await getContractCalcSettingsView(this.prisma, kind);
    return {
      kind,
      windowsWorkOrderMarkupPercent: view.values.windowsWorkOrderMarkupPercent,
      ceilingsWorkOrderCornerPrice:
        kind === ContractDocumentPackageKind.CEILINGS
          ? view.values.ceilingsWorkOrderCornerPrice
          : null,
      updatedAt: view.updatedAt,
      history: view.history,
    };
  }

  async setWorkOrderMarkupSettings(
    kind: ContractDocumentPackageKind,
    dto: {
      windowsWorkOrderMarkupPercent: number;
      /** Только CEILINGS: null — сбросить (строка «Углы» не добавляется). */
      ceilingsWorkOrderCornerPrice?: number | null;
      /** «ГГГГ-ММ-ДД» — с начала будущего дня по Москве; нет — с момента сохранения. */
      applyFromDate?: string | null;
    },
    updatedById?: string,
  ) {
    if (!this.supportsWorkOrderMarkup(kind)) {
      throw new BadRequestException(
        `Наценка заказ-наряда не поддерживается для направления ${kind}`,
      );
    }
    if (
      kind !== ContractDocumentPackageKind.CEILINGS &&
      dto.ceilingsWorkOrderCornerPrice !== undefined
    ) {
      throw new BadRequestException(
        'Стоимость угла заказ-наряда поддерживается только для направления CEILINGS',
      );
    }
    const cornerPrice = dto.ceilingsWorkOrderCornerPrice;
    await applyContractCalcSettingsFrom(this.prisma, {
      kind,
      patch: {
        windowsWorkOrderMarkupPercent: dto.windowsWorkOrderMarkupPercent,
        ...(cornerPrice !== undefined ? { ceilingsWorkOrderCornerPrice: cornerPrice } : {}),
      },
      applyFromDate: dto.applyFromDate,
      changedById: updatedById,
    });
    return this.getWorkOrderMarkupSettings(kind);
  }

  async getWindowsWorkOrderMarkupSettings() {
    return this.getWorkOrderMarkupSettings(ContractDocumentPackageKind.WINDOWS);
  }

  async setWindowsWorkOrderMarkupSettings(dto: SetWindowsWorkOrderMarkupDto, updatedById?: string) {
    return this.setWorkOrderMarkupSettings(
      ContractDocumentPackageKind.WINDOWS,
      { windowsWorkOrderMarkupPercent: dto.windowsWorkOrderMarkupPercent },
      updatedById,
    );
  }

  /** Глобальные налог и наценка заказ-наряда по ремонту (null — не заданы, берутся из данных пакета). */
  async getRepairWorkOrderSettings(): Promise<{
    markupPercent: number | null;
    taxPercent: number | null;
    updatedAt: string | null;
    history: ContractCalcSettingsHistoryItem[];
  }> {
    const view = await getContractCalcSettingsView(this.prisma, ContractDocumentPackageKind.REPAIR);
    return {
      markupPercent: view.values.repairWorkOrderMarkupPercent,
      taxPercent: view.values.repairWorkOrderTaxPercent,
      updatedAt: view.updatedAt,
      history: view.history,
    };
  }

  async setRepairWorkOrderSettings(dto: SetRepairWorkOrderSettingsDto, updatedById?: string) {
    await applyContractCalcSettingsFrom(this.prisma, {
      kind: ContractDocumentPackageKind.REPAIR,
      patch: {
        repairWorkOrderMarkupPercent: dto.markupPercent,
        repairWorkOrderTaxPercent: dto.taxPercent,
      },
      applyFromDate: dto.applyFromDate,
      changedById: updatedById,
    });
    return this.getRepairWorkOrderSettings();
  }

  /**
   * Настройки расчётов конкретного договора: подписанный — на момент подписания, черновик —
   * действующие сейчас. По ним считаются заказ-наряды и оплаты в форме договора.
   */
  async getEffectiveSettings(packageId: string) {
    const pkg = await this.prisma.contractDocumentPackage.findUnique({
      where: { id: packageId },
      select: { kind: true, status: true, formData: true, createdAt: true },
    });
    if (!pkg) {
      throw new NotFoundException('Пакет документов не найден');
    }
    const anchor = contractCalcSettingsAnchor(pkg);
    const resolver = await loadContractCalcSettingsResolver(this.prisma);
    return {
      packageId,
      kind: pkg.kind,
      /** Момент, на который взяты значения: подписание договора или сейчас. */
      anchor: anchor.toISOString(),
      ...resolver.at(pkg.kind, anchor),
    };
  }

  /** Отменяет ещё не начавшийся период настроек расчётов; действующие и прошлые не меняются. */
  async deleteScheduledCalcSettingsPeriod(periodId: string) {
    return deleteScheduledContractCalcSettingsPeriod(this.prisma, periodId);
  }

  // ---------- Поставщики спецификации «Дверей» ----------

  /**
   * Поставщики колонки «Поставщик» спецификации «Дверей» — для выпадающего списка
   * в договоре. Только выбранные супер-админом, действующие и не в корзине,
   * поэтому доступ к списку не зависит от раздела «Поставщики».
   */
  async listDoorsSpecificationSuppliers() {
    const row = await this.prisma.contractDocumentRepairSettings.findUnique({
      where: { kind: ContractDocumentPackageKind.DOORS },
      select: { doorsSpecificationSupplierIds: true },
    });
    const suppliers = await this.findDoorsSuppliers({
      id: { in: row?.doorsSpecificationSupplierIds ?? [] },
      isActive: true,
    });
    return {
      data: suppliers.map((supplier) => ({ id: supplier.id, title: doorsSupplierTitle(supplier) })),
    };
  }

  /** Весь справочник поставщиков (кроме корзины) — для выбора в «Настройках договоров». */
  async listDoorsSupplierOptions() {
    const suppliers = await this.findDoorsSuppliers({});
    return {
      data: suppliers.map((supplier) => ({
        id: supplier.id,
        title: doorsSupplierTitle(supplier),
        legalName: supplier.legalName,
        isActive: supplier.isActive,
      })),
    };
  }

  async getDoorsSettings() {
    const row = await this.prisma.contractDocumentRepairSettings.findUnique({
      where: { kind: ContractDocumentPackageKind.DOORS },
      select: { doorsSpecificationSupplierIds: true, updatedAt: true },
    });
    return {
      kind: ContractDocumentPackageKind.DOORS,
      specificationSupplierIds: await this.filterExistingSupplierIds(
        row?.doorsSpecificationSupplierIds ?? [],
      ),
      updatedAt: row?.updatedAt?.toISOString() ?? null,
    };
  }

  async setDoorsSettings(dto: SetDoorsContractSettingsDto, updatedById?: string) {
    const kind = ContractDocumentPackageKind.DOORS;
    const specificationSupplierIds = await this.filterExistingSupplierIds(
      dto.specificationSupplierIds,
    );
    const row = await this.prisma.contractDocumentRepairSettings.upsert({
      where: { kind },
      create: {
        kind,
        defaultWorkPeriodDays: this.fallbackWorkPeriodDays(kind),
        doorsSpecificationSupplierIds: specificationSupplierIds,
        updatedById: updatedById ?? null,
      },
      update: {
        doorsSpecificationSupplierIds: specificationSupplierIds,
        updatedById: updatedById ?? null,
      },
      select: { doorsSpecificationSupplierIds: true, updatedAt: true },
    });
    return {
      kind,
      specificationSupplierIds: row.doorsSpecificationSupplierIds,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  /** Поставщики вне корзины; сортировка — по названию, как в разделе «Поставщики». */
  private async findDoorsSuppliers(
    where: Prisma.SupplierWhereInput,
  ): Promise<DoorsSupplierRecord[]> {
    const suppliers = await this.prisma.supplier.findMany({
      where: { ...where, deletedAt: null },
      select: DOORS_SUPPLIER_SELECT,
    });
    return sortDoorsSuppliers(suppliers);
  }

  /** Оставляет id поставщиков, которые есть в справочнике (не в корзине), без повторов. */
  private async filterExistingSupplierIds(ids: string[]): Promise<string[]> {
    if (ids.length === 0) return [];
    const existing = new Set(
      (await this.findDoorsSuppliers({ id: { in: ids } })).map((supplier) => supplier.id),
    );
    return ids.filter((id, index) => existing.has(id) && ids.indexOf(id) === index);
  }
}
