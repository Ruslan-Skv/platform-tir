import { normalizeFurniturePackageBlock } from '../../directions/furniture/furnitureLegs';
import {
  normalizeProductAddendumSpecificationLines,
  windowsAddendumSlotHasSpecificationContent,
} from '../../families/product-like/addendum/addendumSpecification';
import { normalizeCeilingsSpecification } from '../../families/product-like/ceilings/ceilingsSpecification';
import { normalizeDoorsSpecificationLines } from '../../families/product-like/specification/doorsSpecification';
import {
  defaultAddendumSlots,
  defaultPackageFormData,
  defaultPackageManagerQuestionnaire1Block,
  defaultPackagePostWorkQuestionnaire2Block,
} from './defaults';
import { resolveExecutorBankFields } from './executorBankFields';
import {
  normalizeAddendumSlotDiscountType,
  normalizeContractDiscountType,
  syncPackageDiscountDerivedFields,
} from './packageContractDiscount';
import type {
  PackageAddendumSlotEstimateBlock,
  PackageAddendumSlotStatus,
  PackageAddendumSlotsTuple,
  PackageAdditionalFile,
  PackageCustomerBlock,
  PackageEstimateBlock,
  PackageFormData,
  PackageIssuedInvoice,
  PackageManagerQuestionnaire1Block,
  PackagePostWorkQuestionnaire2Block,
  ProductSpecificationFileVersion,
} from './types';

/** Максимум фото результатов замера во вкладке «Замер» (синхронизирован с backend). */
export const PACKAGE_MEASUREMENT_PHOTOS_MAX = 5;

/** Максимум картинок с чертежами во вкладке «Чертежи» (синхронизирован с backend). */
export const PACKAGE_DRAWING_PHOTOS_MAX = 10;

/** Максимум скринов чеков об оплате от клиентов (синхронизирован с backend). */
export const PACKAGE_PAYMENT_PROOF_PHOTOS_MAX = 12;

/** Максимум версий файла спецификации товарного пакета (синхронизирован с backend). */
export const PACKAGE_SPECIFICATION_VERSIONS_MAX = 5;

/** Максимум дополнительных файлов на вкладке «Файлы» пакета «Окна» (синхронизирован с backend). */
export const PACKAGE_WINDOWS_ADDITIONAL_FILES_MAX = 20;

/** Дополнительные файлы пакета «Окна» (вкладка «Файлы»): только валидные записи, дедуп по URL. */
export function normalizeWindowsAdditionalFiles(raw: unknown): PackageAdditionalFile[] {
  if (!Array.isArray(raw)) return [];
  const out: PackageAdditionalFile[] = [];
  const seenUrls = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const fileUrl = typeof o.fileUrl === 'string' ? o.fileUrl.trim() : '';
    if (!fileUrl || seenUrls.has(fileUrl)) continue;
    out.push({
      fileUrl,
      fileName: typeof o.fileName === 'string' ? o.fileName.trim() : '',
      uploadedAt: typeof o.uploadedAt === 'string' ? o.uploadedAt.trim() : '',
      size: typeof o.size === 'number' && Number.isFinite(o.size) ? o.size : null,
    });
    seenUrls.add(fileUrl);
  }
  return out.slice(0, PACKAGE_WINDOWS_ADDITIONAL_FILES_MAX);
}

/**
 * Версии файла спецификации товарного пакета. Пустой массив с заданным legacy-файлом
 * (до ведения версий) разворачивается в одну версию №1; legacy-поля всегда синхронизируются
 * с последней версией через `syncProductSpecificationLegacyFields`.
 */
export function normalizeProductSpecificationVersions(
  raw: unknown,
  legacyFileUrl: string,
  legacyFileName: string
): ProductSpecificationFileVersion[] {
  const out: ProductSpecificationFileVersion[] = [];
  const seenUrls = new Set<string>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const o = item as Record<string, unknown>;
      const fileUrl = typeof o.fileUrl === 'string' ? o.fileUrl.trim() : '';
      if (!fileUrl || seenUrls.has(fileUrl)) continue;
      const version = Number(o.version);
      out.push({
        version: Number.isFinite(version) && version >= 1 ? Math.floor(version) : out.length + 1,
        fileUrl,
        fileName: typeof o.fileName === 'string' ? o.fileName.trim() : '',
        uploadedAt: typeof o.uploadedAt === 'string' ? o.uploadedAt.trim() : '',
        size: typeof o.size === 'number' && Number.isFinite(o.size) ? o.size : null,
      });
      seenUrls.add(fileUrl);
    }
  }
  if (!out.length && legacyFileUrl) {
    out.push({
      version: 1,
      fileUrl: legacyFileUrl,
      fileName: legacyFileName,
      uploadedAt: '',
      size: null,
    });
    return out;
  }
  return out.sort((a, b) => a.version - b.version).slice(0, PACKAGE_SPECIFICATION_VERSIONS_MAX);
}

/** URL/имя последней версии файла спецификации — для legacy-полей формы и шаринга клиенту. */
export function syncProductSpecificationLegacyFields(
  versions: ProductSpecificationFileVersion[],
  legacyFileUrl: string,
  legacyFileName: string
): { fileUrl: string; fileName: string } {
  const latest = versions[versions.length - 1];
  if (latest) return { fileUrl: latest.fileUrl, fileName: latest.fileName };
  return { fileUrl: legacyFileUrl, fileName: legacyFileName };
}

function normalizeIssuedInvoices(raw: unknown): PackageIssuedInvoice[] {
  if (!Array.isArray(raw)) return [];
  const out: PackageIssuedInvoice[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const id = typeof o.id === 'string' ? o.id.trim() : '';
    const number = typeof o.number === 'string' ? o.number.trim() : '';
    const date = typeof o.date === 'string' ? o.date.trim() : '';
    const amountRub = Number(o.amountRub);
    const basis = typeof o.basis === 'string' ? o.basis.trim() : '';
    const paymentType = o.paymentType;
    if (!id || !number || !date || !basis || !Number.isFinite(amountRub) || amountRub <= 0) {
      continue;
    }
    if (
      paymentType !== 'PREPAYMENT' &&
      paymentType !== 'ADVANCE' &&
      paymentType !== 'FINAL' &&
      paymentType !== 'AMENDMENT'
    ) {
      continue;
    }
    const row: PackageIssuedInvoice = {
      id,
      number,
      date,
      amountRub,
      basis,
      paymentType,
    };
    const addendumNumber = Number(o.addendumNumber);
    if (Number.isFinite(addendumNumber) && addendumNumber >= 1 && addendumNumber <= 5) {
      row.addendumNumber = addendumNumber;
    }
    out.push(row);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number));
}

export function normalizePackageCustomerBlock(
  raw: Partial<PackageCustomerBlock> | PackageCustomerBlock | undefined | null
): PackageCustomerBlock {
  const base = defaultPackageFormData().customer;
  if (!raw || typeof raw !== 'object') return base;
  const o = { ...base, ...raw } as PackageCustomerBlock & { phones?: unknown };

  let slots: string[] = [];
  if (Array.isArray(o.phones) && o.phones.length > 0) {
    slots = o.phones.map((x) => (typeof x === 'string' ? x : ''));
  } else if ((o.phone ?? '').trim()) {
    slots = [String(o.phone)];
  } else {
    slots = [''];
  }

  const ordered: string[] = [];
  const seen = new Set<string>();
  for (const s of slots) {
    const t = s.trim();
    if (t && !seen.has(t)) {
      seen.add(t);
      ordered.push(t);
    }
  }
  const hadTrailingBlank = slots.length > 0 && String(slots[slots.length - 1] ?? '').trim() === '';
  const phonesOut = ordered.length === 0 ? [''] : hadTrailingBlank ? [...ordered, ''] : ordered;
  const phoneOut = ordered[0] ?? '';

  return {
    ...o,
    phones: phonesOut,
    phone: phoneOut,
  };
}

function normalizeAddendumSlotStatus(raw: unknown): PackageAddendumSlotStatus {
  if (raw === 'PAID') return 'PAID';
  if (raw === 'SIGNED') return 'SIGNED';
  return 'OPEN';
}

function normalizeAddendumSlots(raw: unknown): PackageAddendumSlotsTuple {
  const base = defaultAddendumSlots();
  if (!Array.isArray(raw)) return base;
  const out = [...base] as PackageAddendumSlotEstimateBlock[];
  for (let i = 0; i < 5; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const ids = Array.isArray(o.selectedPresetIds)
      ? o.selectedPresetIds
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .map((x) => x.trim())
      : [];
    const excludedIds = Array.isArray(o.excludedSelectedPresetIds)
      ? o.excludedSelectedPresetIds
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .map((x) => x.trim())
      : [];
    let snapshot: PackageEstimateBlock['snapshot'] = null;
    if (o.snapshot && typeof o.snapshot === 'object' && !Array.isArray(o.snapshot)) {
      const s = o.snapshot as { total?: unknown; rooms?: unknown };
      if (typeof s.total === 'number' && Number.isFinite(s.total) && Array.isArray(s.rooms)) {
        snapshot = {
          total: s.total,
          rooms: s.rooms as NonNullable<PackageEstimateBlock['snapshot']>['rooms'],
        };
      }
    }
    let excludedSnapshot: PackageEstimateBlock['snapshot'] = null;
    if (
      o.excludedSnapshot &&
      typeof o.excludedSnapshot === 'object' &&
      !Array.isArray(o.excludedSnapshot)
    ) {
      const s = o.excludedSnapshot as { total?: unknown; rooms?: unknown };
      if (typeof s.total === 'number' && Number.isFinite(s.total) && Array.isArray(s.rooms)) {
        excludedSnapshot = {
          total: s.total,
          rooms: s.rooms as NonNullable<PackageEstimateBlock['snapshot']>['rooms'],
        };
      }
    }
    out[i] = {
      status: normalizeAddendumSlotStatus(o.status),
      discountType: normalizeAddendumSlotDiscountType(o.discountType),
      discountPercent: typeof o.discountPercent === 'string' ? o.discountPercent : '',
      discountAmount: typeof o.discountAmount === 'string' ? o.discountAmount : '',
      signedAt: typeof o.signedAt === 'string' ? o.signedAt : '',
      paidAt: typeof o.paidAt === 'string' ? o.paidAt : '',
      workPeriodIncreaseDays:
        typeof o.workPeriodIncreaseDays === 'string' ? o.workPeriodIncreaseDays : '',
      selectedPresetIds: ids,
      snapshot,
      excludedSelectedPresetIds: excludedIds,
      excludedSnapshot,
      notes: typeof o.notes === 'string' ? o.notes : '',
      excludedNotes: typeof o.excludedNotes === 'string' ? o.excludedNotes : '',
      specificationAddedLines: normalizeProductAddendumSpecificationLines(
        o.specificationAddedLines
      ),
      specificationExcludedLines: normalizeProductAddendumSpecificationLines(
        o.specificationExcludedLines
      ),
      supplierRequestLinked: o.supplierRequestLinked === true,
    };
  }
  return out as PackageAddendumSlotsTuple;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/** Словарь «id мастера → непустая строка» (даты прикрепления, переопределения разряда). */
function normalizeInstallerStringMap(raw: unknown): Record<string, string> {
  if (!isPlainObject(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw)
      .map(([key, value]) => [key.trim(), typeof value === 'string' ? value.trim() : ''])
      .filter(([key, value]) => key.length > 0 && value.length > 0)
  );
}

function mergeDeep<T extends Record<string, unknown>>(base: T, patch: Record<string, unknown>): T {
  const out = { ...base } as Record<string, unknown>;
  for (const key of Object.keys(patch)) {
    const pv = patch[key];
    const bv = out[key];
    if (isPlainObject(pv) && isPlainObject(bv)) {
      out[key] = mergeDeep(bv as Record<string, unknown>, pv);
    } else if (pv !== undefined) {
      out[key] = pv;
    }
  }
  return out as T;
}

function normalizeManagerQuestionnaire1AfterLoad(
  mq: PackageManagerQuestionnaire1Block & { trafficSource?: string; whyChosenUs?: string }
): PackageManagerQuestionnaire1Block {
  const { trafficSource: legacyTrafficRaw, whyChosenUs: legacyWhyRaw, ...restUnknown } = mq;
  const legacyTraffic = typeof legacyTrafficRaw === 'string' ? legacyTrafficRaw.trim() : '';
  const legacyWhy = typeof legacyWhyRaw === 'string' ? legacyWhyRaw.trim() : '';

  const merged: PackageManagerQuestionnaire1Block = {
    ...defaultPackageManagerQuestionnaire1Block(),
    ...restUnknown,
    trafficSourceCheckedIds: Array.isArray(mq.trafficSourceCheckedIds)
      ? [...mq.trafficSourceCheckedIds]
      : [],
    trafficSourceRecommendationWho: mq.trafficSourceRecommendationWho ?? '',
    trafficSourcePreviousContractNumber: mq.trafficSourcePreviousContractNumber ?? '',
    trafficSourceOtherText: mq.trafficSourceOtherText ?? '',
    whyChosenCheckedIds: Array.isArray(mq.whyChosenCheckedIds) ? [...mq.whyChosenCheckedIds] : [],
    whyChosenRelativesWho: mq.whyChosenRelativesWho ?? '',
    whyChosenMasterContractOrAddress: mq.whyChosenMasterContractOrAddress ?? '',
    whyChosenManagerAdvisedName: mq.whyChosenManagerAdvisedName ?? '',
    whyChosenReviewSite: mq.whyChosenReviewSite ?? '',
    whyChosenOtherReason: mq.whyChosenOtherReason ?? '',
  };

  const hasNewTraffic =
    merged.trafficSourceCheckedIds.length > 0 ||
    merged.trafficSourceRecommendationWho.trim() !== '' ||
    merged.trafficSourcePreviousContractNumber.trim() !== '' ||
    merged.trafficSourceOtherText.trim() !== '';

  const hasNewWhy =
    merged.whyChosenCheckedIds.length > 0 ||
    merged.whyChosenRelativesWho.trim() !== '' ||
    merged.whyChosenMasterContractOrAddress.trim() !== '' ||
    merged.whyChosenManagerAdvisedName.trim() !== '' ||
    merged.whyChosenReviewSite.trim() !== '' ||
    merged.whyChosenOtherReason.trim() !== '';

  let out = merged;
  if (legacyTraffic && !hasNewTraffic) {
    out = {
      ...out,
      trafficSourceCheckedIds: ['traffic_other'],
      trafficSourceOtherText: legacyTraffic,
    };
  }
  if (legacyWhy && !hasNewWhy) {
    out = {
      ...out,
      whyChosenCheckedIds: ['why_other'],
      whyChosenOtherReason: legacyWhy,
    };
  }
  return out;
}

const ADDENDUM_DATE_SLOT_COUNT = 5;

function normalizeAddendumDocumentDates(raw: unknown): [string, string, string, string, string] {
  const empty: [string, string, string, string, string] = ['', '', '', '', ''];
  if (!Array.isArray(raw)) return empty;
  const out: string[] = [...empty];
  for (let i = 0; i < ADDENDUM_DATE_SLOT_COUNT; i++) {
    const v = raw[i];
    out[i] = typeof v === 'string' ? v : '';
  }
  return out as [string, string, string, string, string];
}

/** Сколько вкладок Д/с №1…№5 показано в редакторе пакета (0…5). */
export function clampPackageAddendumSlotCount(raw: unknown): number {
  const x =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string'
        ? parseInt(String(raw).trim(), 10)
        : NaN;
  if (!Number.isFinite(x) || x < 0) return 0;
  if (x > 5) return 5;
  return Math.trunc(x);
}

function _normalizeAddendumSlotCount(raw: unknown): number {
  return clampPackageAddendumSlotCount(raw);
}

/** Слот можно убрать кнопкой «− Д/с»: дата в шапке не считается заполнением. */
export function isPackageAddendumSlotRemovable(
  slot: PackageAddendumSlotEstimateBlock | undefined
): boolean {
  if (!slot) return true;
  if ((slot.workPeriodIncreaseDays ?? '').trim() !== '') return false;
  const hasSelected = (slot.selectedPresetIds?.length ?? 0) > 0;
  const hasExcluded = (slot.excludedSelectedPresetIds?.length ?? 0) > 0;
  const snapshotTotal = slot.snapshot?.total;
  const hasSnapshotTotal = typeof snapshotTotal === 'number' && Number.isFinite(snapshotTotal);
  const hasSnapshot = Boolean(slot.snapshot?.rooms?.length) || hasSnapshotTotal;
  const excludedTotal = slot.excludedSnapshot?.total;
  const hasExcludedSnapshotTotal =
    typeof excludedTotal === 'number' && Number.isFinite(excludedTotal);
  const hasExcludedSnapshot =
    Boolean(slot.excludedSnapshot?.rooms?.length) || hasExcludedSnapshotTotal;
  const hasNotes = (slot.notes ?? '').trim() !== '' || (slot.excludedNotes ?? '').trim() !== '';
  const hasSpec = windowsAddendumSlotHasSpecificationContent(slot);
  const isSigned =
    slot.status === 'SIGNED' || slot.status === 'PAID' || (slot.signedAt ?? '').trim() !== '';
  const isPaid = (slot.paidAt ?? '').trim() !== '';
  return !(
    hasSelected ||
    hasExcluded ||
    hasSnapshot ||
    hasExcludedSnapshot ||
    hasNotes ||
    hasSpec ||
    isSigned ||
    isPaid
  );
}

function isPackageAddendumSlotUnused(
  slot: PackageAddendumSlotEstimateBlock | undefined,
  documentDate: string | undefined
): boolean {
  if ((documentDate ?? '').trim() !== '') return false;
  return isPackageAddendumSlotRemovable(slot);
}

/** Дата в шапке Д/с: только для неподписанных слотов, если поле пустое. */
export function applyOpenAddendumDocumentDateAutofill(
  form: PackageFormData,
  todayDdMmYyyy: string
): { form: PackageFormData; changed: boolean } {
  const nextDates = [...form.addendumDocumentDates] as PackageFormData['addendumDocumentDates'];
  let changed = false;
  for (let i = 0; i < form.addendumSlotCount; i++) {
    const slot = form.addendumSlots[i];
    const status = slot?.status ?? 'OPEN';
    if (status === 'SIGNED' || status === 'PAID') continue;
    if (nextDates[i]?.trim()) continue;
    nextDates[i] = todayDdMmYyyy;
    changed = true;
  }
  if (!changed) return { form, changed: false };
  return { form: { ...form, addendumDocumentDates: nextDates }, changed: true };
}

export function isPackageAddendumSlotEditable(
  slot: PackageAddendumSlotEstimateBlock | undefined
): boolean {
  if (!slot) return true;
  return slot.status !== 'SIGNED' && slot.status !== 'PAID';
}

/** После загрузки: не показывать пустой хвост; не скрывать слот с данными. */
function resolvePackageAddendumSlotCountAfterLoad(
  storedCount: unknown,
  slots: PackageAddendumSlotsTuple,
  dates: [string, string, string, string, string]
): number {
  let count = clampPackageAddendumSlotCount(storedCount);

  let minFromData = 0;
  for (let i = 4; i >= 0; i--) {
    if (!isPackageAddendumSlotUnused(slots[i], dates[i])) {
      minFromData = i + 1;
      break;
    }
  }
  if (minFromData > count) count = minFromData;

  return count;
}

function normalizePostWorkQuestionnaire2AfterLoad(
  q: PackagePostWorkQuestionnaire2Block | undefined | null
): PackagePostWorkQuestionnaire2Block {
  const base = defaultPackagePostWorkQuestionnaire2Block();
  if (!q || typeof q !== 'object') return base;
  const rt: Partial<PackagePostWorkQuestionnaire2Block['ratingTrades']> =
    q.ratingTrades && typeof q.ratingTrades === 'object' ? q.ratingTrades : {};
  const ratingMasters =
    q.ratingMasters === 1 ||
    q.ratingMasters === 2 ||
    q.ratingMasters === 3 ||
    q.ratingMasters === 4 ||
    q.ratingMasters === 5
      ? q.ratingMasters
      : rt.windows === 1 ||
          rt.windows === 2 ||
          rt.windows === 3 ||
          rt.windows === 4 ||
          rt.windows === 5
        ? rt.windows
        : null;
  return {
    ...base,
    ...q,
    ratingMasters,
    ratingTrades: {
      ...base.ratingTrades,
      ...rt,
    },
  };
}

export function mergePackageFormData(raw: unknown): PackageFormData {
  const base = defaultPackageFormData();
  if (!isPlainObject(raw)) return base;
  const merged = mergeDeep(
    base as unknown as Record<string, unknown>,
    raw
  ) as unknown as PackageFormData;
  const mergedCustomer = normalizePackageCustomerBlock(merged.customer);
  const executorBank = resolveExecutorBankFields(merged.executor);
  const mergedExecutor = {
    ...merged.executor,
    bankName: merged.executor.bankName?.trim() || executorBank.bankName,
    bankBik: merged.executor.bankBik?.trim() || executorBank.bankBik,
    bankCorrAccount: merged.executor.bankCorrAccount?.trim() || executorBank.bankCorrAccount,
    bankSettlementAccount:
      merged.executor.bankSettlementAccount?.trim() || executorBank.bankSettlementAccount,
    bankDetails: merged.executor.bankDetails?.trim() || executorBank.bankDetailsComposed,
  };
  const addendumDocumentDates = normalizeAddendumDocumentDates(
    (merged as unknown as Record<string, unknown>).addendumDocumentDates
  );
  const addendumSlots = normalizeAddendumSlots(
    (merged as unknown as Record<string, unknown>).addendumSlots
  );
  const addendumSlotCount = resolvePackageAddendumSlotCountAfterLoad(
    (merged as unknown as Record<string, unknown>).addendumSlotCount,
    addendumSlots,
    addendumDocumentDates
  );
  // «Показывать стоимость в каждой позиции» заказ-нарядов — настройка просмотра, а не данные пакета:
  // чек-бокс при загрузке всегда выключен, сохранённое значение не учитываем.
  const mergedWorkOrder = {
    ...merged.workOrder,
    showLineAmounts: false,
  };
  return syncPackageDiscountDerivedFields({
    ...merged,
    customer: mergedCustomer,
    executor: mergedExecutor,
    workOrder: mergedWorkOrder,
    contract: {
      ...merged.contract,
      discountType: normalizeContractDiscountType(merged.contract?.discountType),
      discountAmount:
        typeof merged.contract?.discountAmount === 'string' ? merged.contract.discountAmount : '',
    },
    selectedRepairInstallerIds: Array.isArray(
      (merged as unknown as Record<string, unknown>).selectedRepairInstallerIds
    )
      ? (
          (merged as unknown as Record<string, unknown>).selectedRepairInstallerIds as unknown[]
        ).filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : [],
    finalEstimateInstallerAssignments: isPlainObject(
      (merged as unknown as Record<string, unknown>).finalEstimateInstallerAssignments
    )
      ? Object.fromEntries(
          Object.entries(
            (merged as unknown as Record<string, unknown>)
              .finalEstimateInstallerAssignments as Record<string, unknown>
          )
            .map(([key, value]) => [
              key.trim(),
              isPlainObject(value) ? String(value.installerId ?? '').trim() : '',
            ])
            .filter(([key, installerId]) => key.length > 0 && installerId.length > 0)
            .map(([key, installerId]) => [key, { installerId }])
        )
      : {},
    installerAttachedAt: normalizeInstallerStringMap(
      (merged as unknown as Record<string, unknown>).installerAttachedAt
    ),
    installerGradeOverrides: normalizeInstallerStringMap(
      (merged as unknown as Record<string, unknown>).installerGradeOverrides
    ),
    managerQuestionnaire1: normalizeManagerQuestionnaire1AfterLoad(
      merged.managerQuestionnaire1 as PackageManagerQuestionnaire1Block & {
        trafficSource?: string;
        whyChosenUs?: string;
      }
    ),
    postWorkQuestionnaire2: normalizePostWorkQuestionnaire2AfterLoad(merged.postWorkQuestionnaire2),
    addendumSlotCount,
    addendumDocumentDates,
    addendumSlots,
    contractPaidAt:
      typeof (merged as unknown as Record<string, unknown>).contractPaidAt === 'string'
        ? String((merged as unknown as Record<string, unknown>).contractPaidAt)
        : '',
    repairWorkStartActSignedAt:
      typeof (merged as unknown as Record<string, unknown>).repairWorkStartActSignedAt === 'string'
        ? String((merged as unknown as Record<string, unknown>).repairWorkStartActSignedAt)
        : '',
    repairWorkStartActPhotoUrl:
      typeof (merged as unknown as Record<string, unknown>).repairWorkStartActPhotoUrl === 'string'
        ? String((merged as unknown as Record<string, unknown>).repairWorkStartActPhotoUrl)
        : '',
    repairContractCloseActSignedAt:
      typeof (merged as unknown as Record<string, unknown>).repairContractCloseActSignedAt ===
      'string'
        ? String((merged as unknown as Record<string, unknown>).repairContractCloseActSignedAt)
        : '',
    repairContractCloseActPhotoUrl:
      typeof (merged as unknown as Record<string, unknown>).repairContractCloseActPhotoUrl ===
      'string'
        ? String((merged as unknown as Record<string, unknown>).repairContractCloseActPhotoUrl)
        : '',
    measurementPhotoUrls: (() => {
      const raw = (merged as unknown as Record<string, unknown>).measurementPhotoUrls;
      if (!Array.isArray(raw)) return [] as string[];
      return raw
        .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
        .map((u) => u.trim())
        .slice(0, PACKAGE_MEASUREMENT_PHOTOS_MAX);
    })(),
    drawingPhotoUrls: (() => {
      const raw = (merged as unknown as Record<string, unknown>).drawingPhotoUrls;
      if (!Array.isArray(raw)) return [] as string[];
      return raw
        .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
        .map((u) => u.trim())
        .slice(0, PACKAGE_DRAWING_PHOTOS_MAX);
    })(),
    paymentProofPhotoUrls: (() => {
      const raw = (merged as unknown as Record<string, unknown>).paymentProofPhotoUrls;
      if (!Array.isArray(raw)) return [] as string[];
      return raw
        .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
        .map((u) => u.trim())
        .slice(0, PACKAGE_PAYMENT_PROOF_PHOTOS_MAX);
    })(),
    linkedMeasurementId:
      typeof (merged as unknown as Record<string, unknown>).linkedMeasurementId === 'string'
        ? String((merged as unknown as Record<string, unknown>).linkedMeasurementId).trim()
        : '',
    productSpecificationAmount: (() => {
      const rec = merged as unknown as Record<string, unknown>;
      if (typeof rec.productSpecificationAmount === 'string')
        return String(rec.productSpecificationAmount);
      if (typeof rec.windowsSpecificationAmount === 'string')
        return String(rec.windowsSpecificationAmount);
      return '';
    })(),
    ...(() => {
      const rec = merged as unknown as Record<string, unknown>;
      const legacyFileUrl =
        typeof rec.productSpecificationFileUrl === 'string'
          ? String(rec.productSpecificationFileUrl)
          : typeof rec.windowsSpecificationFileUrl === 'string'
            ? String(rec.windowsSpecificationFileUrl)
            : '';
      const legacyFileName =
        typeof rec.productSpecificationFileName === 'string'
          ? String(rec.productSpecificationFileName)
          : typeof rec.windowsSpecificationFileName === 'string'
            ? String(rec.windowsSpecificationFileName)
            : '';
      const versions = normalizeProductSpecificationVersions(
        rec.productSpecificationVersions,
        legacyFileUrl,
        legacyFileName
      );
      const legacy = syncProductSpecificationLegacyFields(versions, legacyFileUrl, legacyFileName);
      return {
        productSpecificationVersions: versions,
        productSpecificationFileUrl: legacy.fileUrl,
        productSpecificationFileName: legacy.fileName,
      };
    })(),
    windowsAdditionalFiles: normalizeWindowsAdditionalFiles(
      (merged as unknown as Record<string, unknown>).windowsAdditionalFiles
    ),
    doorsSpecificationLines: normalizeDoorsSpecificationLines(
      (merged as unknown as Record<string, unknown>).doorsSpecificationLines
    ),
    doorsSupplierRequestLines: (() => {
      const raw = (merged as unknown as Record<string, unknown>).doorsSupplierRequestLines;
      return Array.isArray(raw) ? normalizeDoorsSpecificationLines(raw) : null;
    })(),
    doorsSpecificationDiscountPercent:
      typeof (merged as unknown as Record<string, unknown>).doorsSpecificationDiscountPercent ===
      'string'
        ? String((merged as unknown as Record<string, unknown>).doorsSpecificationDiscountPercent)
        : '',
    ceilingsSpecification: normalizeCeilingsSpecification(
      (merged as unknown as Record<string, unknown>).ceilingsSpecification
    ),
    furniture: normalizeFurniturePackageBlock(
      (merged as unknown as Record<string, unknown>).furniture
    ),
    estimateObjectGroupKey:
      typeof (merged as unknown as Record<string, unknown>).estimateObjectGroupKey === 'string'
        ? String((merged as unknown as Record<string, unknown>).estimateObjectGroupKey)
        : '',
    issuedInvoices: normalizeIssuedInvoices(
      (merged as unknown as Record<string, unknown>).issuedInvoices
    ),
  });
}
