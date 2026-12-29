import { Injectable } from '@nestjs/common';
import { ContractDocumentPackageKind } from '@prisma/client';

import { SetGlobalExecutorProfilesDto } from './dto/settings/set-global-executor-profiles.dto';
import { SetGlobalContractTemplatesDto } from './dto/settings/set-global-contract-templates.dto';
import { SetGlobalSignatoryProfilesDto } from './dto/settings/set-global-signatory-profiles.dto';
import { SetGlobalEstimatePresetsDto } from './dto/settings/set-global-estimate-presets.dto';
import { SetGlobalContractTemplateDto } from './dto/settings/set-global-contract-template.dto';
import { CreateContractDocumentPackageDto } from './dto/create-contract-document-package.dto';
import { UpdateContractDocumentPackageDto } from './dto/update-contract-document-package.dto';
import {
  ApplyRepairWorkPeriodToAllDto,
  SetRepairContractSettingsDto,
} from './dto/settings/set-repair-settings.dto';
import { SetRepairWorkOrderSettingsDto } from './dto/settings/set-repair-work-order-settings.dto';
import { SetDoorsContractSettingsDto } from './dto/settings/set-doors-settings.dto';
import { SetWindowsWorkOrderMarkupDto } from './dto/settings/set-windows-work-order-markup.dto';
import { SetWindowsContractSettingsDto } from './dto/settings/set-windows-settings.dto';
import { ContractDocumentPackageGlobalLibraryService } from './contract-document-package-global-library.service';
import { ContractDocumentPackageEstimatePresetsService } from './contract-document-package-estimate-presets.service';
import {
  type EstimateTransferPayload,
  ContractDocumentPackageEstimateTransferService,
} from './contract-document-package-estimate-transfer.service';
import { ContractDocumentPackageKindSettingsService } from './contract-document-package-kind-settings.service';
import { ContractDocumentPackageCrudService } from './contract-document-package-crud.service';
import { ContractDocumentPackageSigningRevertService } from './signing/contract-document-package-signing-revert.service';
import { ContractDocumentPackageSigningReSignService } from './signing/contract-document-package-signing-resign.service';
import { ContractDocumentPackageActReplacementService } from './acts/contract-document-package-act-replacement.service';
import type { ContractActKind } from './form/act-replacement';
import {
  ContractDocumentPackageListService,
  type ContractDocumentPackageFindAllFilters,
} from './list-pipeline/contract-document-package-list.service';
import { ContractDocumentPackageCeilingsPriceListService } from './contract-document-package-ceilings-price-list.service';
import { SetCeilingsPriceListDto } from './dto/settings/set-ceilings-price-list.dto';

@Injectable()
export class ContractDocumentPackagesService {
  constructor(
    private readonly crud: ContractDocumentPackageCrudService,
    private readonly signingRevert: ContractDocumentPackageSigningRevertService,
    private readonly signingReSign: ContractDocumentPackageSigningReSignService,
    private readonly actReplacement: ContractDocumentPackageActReplacementService,
    private readonly list: ContractDocumentPackageListService,
    private readonly globalLibrary: ContractDocumentPackageGlobalLibraryService,
    private readonly estimatePresets: ContractDocumentPackageEstimatePresetsService,
    private readonly estimateTransfer: ContractDocumentPackageEstimateTransferService,
    private readonly kindSettings: ContractDocumentPackageKindSettingsService,
    private readonly ceilingsPriceList: ContractDocumentPackageCeilingsPriceListService,
  ) {}

  create(dto: CreateContractDocumentPackageDto, createdById?: string) {
    return this.crud.create(dto, createdById);
  }

  findAll(filters?: ContractDocumentPackageFindAllFilters) {
    return this.list.findAll(filters);
  }

  findOne(id: string, options?: { allowTrashed?: boolean }) {
    return this.crud.findOne(id, options);
  }

  findTrash(
    kind: ContractDocumentPackageKind,
    params?: { search?: string; page?: number; limit?: number },
  ) {
    return this.crud.findTrash(kind, params);
  }

  update(
    id: string,
    dto: UpdateContractDocumentPackageDto,
    savedById?: string | null,
    actorRole?: string | null,
  ) {
    return this.crud.update(id, dto, savedById, actorRole);
  }

  /** Супер-админ: отмена подписания договора и возврат в работу (без окна хаба). */
  revertSigning(id: string, actorUserId?: string | null) {
    return this.signingRevert.revertSigning(id, actorUserId);
  }

  /** Супер-админ: повторное подписание после отмены — с прежней датой заключения и суммами. */
  reSign(id: string, actorUserId?: string | null) {
    return this.signingReSign.reSign(id, actorUserId);
  }

  /** Супер-админ: отмена подписания доп. соглашения (без окна хаба). */
  revertAddendumSigning(id: string, ordinal: number, actorUserId?: string | null) {
    return this.signingRevert.revertAddendumSigning(id, ordinal, actorUserId);
  }

  /** Супер-админ: открыть замену актов конкретного договора (по просьбе менеджера). */
  unlockActReplacement(id: string, acts: ContractActKind[], actorUserId?: string | null) {
    return this.actReplacement.unlockActReplacement(id, acts, actorUserId);
  }

  /** Супер-админ: закрыть неиспользованное разрешение на замену актов. */
  lockActReplacement(id: string, acts: ContractActKind[]) {
    return this.actReplacement.lockActReplacement(id, acts);
  }

  /** Замена прикреплённого акта — только при открытом супер-админом разрешении. */
  replaceAct(
    id: string,
    input: { act: ContractActKind; signedAt: string; photoUrl: string },
    actor?: { id?: string | null; role?: string | null },
  ) {
    return this.actReplacement.replaceAct(id, input, actor);
  }

  listVersions(packageId: string) {
    return this.crud.listVersions(packageId);
  }

  getVersion(packageId: string, versionId: string) {
    return this.crud.getVersion(packageId, versionId);
  }

  moveToTrash(id: string, actorUserId?: string) {
    return this.crud.moveToTrash(id, actorUserId);
  }

  restoreFromTrash(id: string) {
    return this.crud.restoreFromTrash(id);
  }

  remove(id: string, actorUserId?: string) {
    return this.crud.remove(id, actorUserId);
  }

  getGlobalTemplate(kind: ContractDocumentPackageKind, tab: string) {
    return this.globalLibrary.getGlobalTemplate(kind, tab);
  }

  setGlobalTemplate(dto: SetGlobalContractTemplateDto, updatedById?: string) {
    return this.globalLibrary.setGlobalTemplate(dto, updatedById);
  }

  getGlobalContractTemplates(kind: ContractDocumentPackageKind) {
    return this.globalLibrary.getGlobalContractTemplates(kind);
  }

  findContractTemplatesTrash(
    kind: ContractDocumentPackageKind,
    params?: { search?: string; page?: number; limit?: number },
  ) {
    return this.globalLibrary.findContractTemplatesTrash(kind, params);
  }

  trashContractTemplate(
    kind: ContractDocumentPackageKind,
    templateId: string,
    actorUserId?: string,
  ) {
    return this.globalLibrary.trashContractTemplate(kind, templateId, actorUserId);
  }

  restoreContractTemplateFromTrash(
    kind: ContractDocumentPackageKind,
    templateId: string,
    updatedById?: string,
  ) {
    return this.globalLibrary.restoreContractTemplateFromTrash(kind, templateId, updatedById);
  }

  setGlobalContractTemplates(dto: SetGlobalContractTemplatesDto, updatedById?: string) {
    return this.globalLibrary.setGlobalContractTemplates(dto, updatedById);
  }

  getGlobalExecutorProfiles(kind: ContractDocumentPackageKind) {
    return this.globalLibrary.getGlobalExecutorProfiles(kind);
  }

  setGlobalExecutorProfiles(dto: SetGlobalExecutorProfilesDto, updatedById?: string) {
    return this.globalLibrary.setGlobalExecutorProfiles(dto, updatedById);
  }

  getGlobalSignatoryProfiles(kind: ContractDocumentPackageKind) {
    return this.globalLibrary.getGlobalSignatoryProfiles(kind);
  }

  setGlobalSignatoryProfiles(dto: SetGlobalSignatoryProfilesDto, updatedById?: string) {
    return this.globalLibrary.setGlobalSignatoryProfiles(dto, updatedById);
  }

  getGlobalEstimatePresets(kind: ContractDocumentPackageKind) {
    return this.estimatePresets.getGlobalEstimatePresets(kind);
  }

  findEstimatePresetsTrash(
    kind: ContractDocumentPackageKind,
    params?: { search?: string; page?: number; limit?: number; createdById?: string },
  ) {
    return this.estimatePresets.findEstimatePresetsTrash(kind, params);
  }

  trashEstimatePreset(kind: ContractDocumentPackageKind, presetId: string, actorUserId?: string) {
    return this.estimatePresets.trashEstimatePreset(kind, presetId, actorUserId);
  }

  restoreEstimatePresetFromTrash(kind: ContractDocumentPackageKind, presetId: string) {
    return this.estimatePresets.restoreEstimatePresetFromTrash(kind, presetId);
  }

  listGlobalEstimatePresetsHistory(kind: ContractDocumentPackageKind) {
    return this.estimatePresets.listGlobalEstimatePresetsHistory(kind);
  }

  setGlobalEstimatePresets(dto: SetGlobalEstimatePresetsDto, updatedById?: string) {
    return this.estimatePresets.setGlobalEstimatePresets(dto, updatedById);
  }

  /** Экспорт расчёта (со связкой, объектом и каталогом) в файл переноса — только суперадмин. */
  exportEstimatePreset(kind: ContractDocumentPackageKind, presetId: string) {
    return this.estimateTransfer.exportEstimatePreset(kind, presetId);
  }

  /** Импорт файла экспорта расчёта в текущую базу — только суперадмин. */
  importEstimatePreset(payload: EstimateTransferPayload, updatedById?: string) {
    return this.estimateTransfer.importEstimatePreset(payload, updatedById);
  }

  resolveDefaultWorkPeriodDays(kind: ContractDocumentPackageKind) {
    return this.kindSettings.resolveDefaultWorkPeriodDays(kind);
  }

  resolveDefaultRepairWorkPeriodDays() {
    return this.kindSettings.resolveDefaultRepairWorkPeriodDays();
  }

  getWorkPeriodSettings(kind: ContractDocumentPackageKind) {
    return this.kindSettings.getWorkPeriodSettings(kind);
  }

  getRepairSettings() {
    return this.kindSettings.getRepairSettings();
  }

  getWindowsSettings() {
    return this.kindSettings.getWindowsSettings();
  }

  setWorkPeriodSettings(
    kind: ContractDocumentPackageKind,
    dto: SetRepairContractSettingsDto,
    updatedById?: string,
  ) {
    return this.kindSettings.setWorkPeriodSettings(kind, dto, updatedById);
  }

  setRepairSettings(dto: SetRepairContractSettingsDto, updatedById?: string) {
    return this.kindSettings.setRepairSettings(dto, updatedById);
  }

  setWindowsSettings(dto: SetWindowsContractSettingsDto, updatedById?: string) {
    return this.kindSettings.setWindowsSettings(dto, updatedById);
  }

  applyWorkPeriodToAllPackages(
    kind: ContractDocumentPackageKind,
    dto: ApplyRepairWorkPeriodToAllDto,
  ) {
    return this.kindSettings.applyWorkPeriodToAllPackages(kind, dto);
  }

  applyRepairWorkPeriodToAllPackages(dto: ApplyRepairWorkPeriodToAllDto) {
    return this.kindSettings.applyRepairWorkPeriodToAllPackages(dto);
  }

  applyWindowsWorkPeriodToAllPackages(dto: ApplyRepairWorkPeriodToAllDto) {
    return this.kindSettings.applyWindowsWorkPeriodToAllPackages(dto);
  }

  resolveWorkOrderMarkupPercent(kind: ContractDocumentPackageKind) {
    return this.kindSettings.resolveWorkOrderMarkupPercent(kind);
  }

  resolveWindowsWorkOrderMarkupPercent() {
    return this.kindSettings.resolveWindowsWorkOrderMarkupPercent();
  }

  getWorkOrderMarkupSettings(kind: ContractDocumentPackageKind) {
    return this.kindSettings.getWorkOrderMarkupSettings(kind);
  }

  setWorkOrderMarkupSettings(
    kind: ContractDocumentPackageKind,
    dto: {
      windowsWorkOrderMarkupPercent: number;
      ceilingsWorkOrderCornerPrice?: number | null;
      /** «ГГГГ-ММ-ДД» — с начала будущего дня по Москве; нет — с момента сохранения. */
      applyFromDate?: string | null;
    },
    updatedById?: string,
  ) {
    return this.kindSettings.setWorkOrderMarkupSettings(kind, dto, updatedById);
  }

  getWindowsWorkOrderMarkupSettings() {
    return this.kindSettings.getWindowsWorkOrderMarkupSettings();
  }

  setWindowsWorkOrderMarkupSettings(dto: SetWindowsWorkOrderMarkupDto, updatedById?: string) {
    return this.kindSettings.setWindowsWorkOrderMarkupSettings(dto, updatedById);
  }

  getRepairWorkOrderSettings() {
    return this.kindSettings.getRepairWorkOrderSettings();
  }

  setRepairWorkOrderSettings(dto: SetRepairWorkOrderSettingsDto, updatedById?: string) {
    return this.kindSettings.setRepairWorkOrderSettings(dto, updatedById);
  }

  /** Настройки расчётов конкретного договора: подписанный — на момент подписания, черновик — сейчас. */
  getEffectiveSettings(packageId: string) {
    return this.kindSettings.getEffectiveSettings(packageId);
  }

  /** Отменяет ещё не начавшийся период настроек расчётов. */
  deleteScheduledCalcSettingsPeriod(periodId: string) {
    return this.kindSettings.deleteScheduledCalcSettingsPeriod(periodId);
  }

  listDoorsSpecificationSuppliers() {
    return this.kindSettings.listDoorsSpecificationSuppliers();
  }

  listDoorsSupplierOptions() {
    return this.kindSettings.listDoorsSupplierOptions();
  }

  getDoorsSettings() {
    return this.kindSettings.getDoorsSettings();
  }

  setDoorsSettings(dto: SetDoorsContractSettingsDto, updatedById?: string) {
    return this.kindSettings.setDoorsSettings(dto, updatedById);
  }

  getCeilingsPriceList() {
    return this.ceilingsPriceList.getPriceList();
  }

  setCeilingsPriceList(dto: SetCeilingsPriceListDto, updatedById?: string) {
    return this.ceilingsPriceList.setPriceList(dto, updatedById);
  }
}
