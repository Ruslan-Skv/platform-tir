import type {
  ContractDocumentPackageKind,
  ContractEstimateGroup,
  ContractEstimatePreset,
} from '@/shared/api/admin-contract-document-packages';

import {
  computeProductContractCostBreakdown,
  productContractTotalToContractFields,
} from '../../families/product-like/cost/productContractCostBreakdown';
import { formatMoneyWholeGrouped } from '../form/moneyWhole';
import {
  applyPackageContractDiscountToNullableBase,
  packageEstimateTotalToContractFields,
  syncPackageDiscountDerivedFields,
} from '../form/packageContractDiscount';
import type { PackageFormData } from '../form/packageForm';
import { isPackageEstimateFrozen } from './estimateFreeze';

/**
 * Пересчёт блока estimate + сумм договора по списку id пресетов (как в редакторе пакета).
 * `productDirection`: итог договора продуктовых направлений = работы (смета) + изделия
 * (спецификация), поэтому пересчёт сметы не должен затирать изделия из суммы договора.
 */
export type ApplyEstimatePresetIdsOptions = {
  productDirection?: boolean;
};

/** Поля блока contract после снятия/пересчёта сметы: продуктовые направления — итог с изделиями. */
function contractTotalsForEstimate(
  previous: PackageFormData,
  snapshot: PackageFormData['estimate']['snapshot'],
  productDirection?: boolean
): ReturnType<typeof packageEstimateTotalToContractFields> {
  if (!productDirection) {
    return packageEstimateTotalToContractFields(
      applyPackageContractDiscountToNullableBase(
        snapshot?.total ?? null,
        previous.contract.discountPercent
      )
    );
  }
  return productContractTotalToContractFields(
    computeProductContractCostBreakdown({
      ...previous,
      estimate: { ...previous.estimate, snapshot },
    }).totalAmount
  );
}

/** Снятие основной сметы договора: очистить снимок и суммы в блоке договора (не из шаблона вручную). */
function detachMainPackageEstimateFromForm(
  previous: PackageFormData,
  productDirection?: boolean
): PackageFormData {
  const cleared = contractTotalsForEstimate(previous, null, productDirection);
  return syncPackageDiscountDerivedFields({
    ...previous,
    estimateObjectGroupKey: '',
    contract: {
      ...previous.contract,
      totalAmount: cleared.totalAmount,
      totalAmountWords: cleared.totalAmountWords,
      recommendedPrepayment: cleared.recommendedPrepayment,
    },
    estimate: {
      ...previous.estimate,
      selectedPresetId: '',
      selectedPresetIds: [],
      snapshot: null,
      notes: '',
    },
  });
}

export type EstimateSnapshotLine = {
  name: string;
  unit: string;
  quantity: number;
  price: number;
  amount: number;
  /** Id позиции каталога (пишется при сохранении сметы из ответа calculate). */
  itemId?: string;
  /** Наценка расчёта к позиции не применяется (например, «Дополнительные виды работ»). */
  noMarkup?: boolean;
};

export type EstimateSnapshotRoom = {
  name: string;
  total: number;
  lines: EstimateSnapshotLine[];
  /**
   * Индекс помещения в исходном (нефильтрованном) снимке расчёта. Проставляется фильтром
   * границ работ: после отбрасывания позиций/помещений позиция в массиве больше не совпадает
   * с исходной, а нарезка секций сметы по категориям считается по исходным индексам.
   */
  sourceRoomIndex?: number;
};

export type EstimateSnapshot = {
  total: number;
  rooms: EstimateSnapshotRoom[];
};

const ESTIMATE_ADDITIONAL_MARKUP_MAX = 999;

/** Разбор ввода наценки: пусто → undefined (сброс своей наценки), иначе число (NaN → undefined). */
export function parseOptionalPercentInput(raw: string): number | undefined {
  const t = raw.trim().replace(',', '.');
  if (!t) return undefined;
  const n = Number(t);
  if (!Number.isFinite(n)) return undefined;
  return n;
}

export function clampEstimateAdditionalMarkupPercent(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  if (raw < 0) return 0;
  if (raw > ESTIMATE_ADDITIONAL_MARKUP_MAX) return ESTIMATE_ADDITIONAL_MARKUP_MAX;
  return raw;
}

export function getGroupEstimateAdditionalMarkupPercent(
  groupId: string | undefined,
  groups: ContractEstimateGroup[]
): number {
  if (!groupId) return 0;
  const g = groups.find((x) => x.id === groupId);
  if (
    !g ||
    typeof g.additionalMarkupPercent !== 'number' ||
    !Number.isFinite(g.additionalMarkupPercent)
  ) {
    return 0;
  }
  return clampEstimateAdditionalMarkupPercent(g.additionalMarkupPercent);
}

/** Наценка на расчёт; если на расчёте не задана — для расчёта в объекте используется наценка объекта. */
export function getEffectiveEstimateAdditionalMarkupPercent(
  preset: ContractEstimatePreset,
  groups: ContractEstimateGroup[]
): number {
  if (
    typeof preset.additionalMarkupPercent === 'number' &&
    Number.isFinite(preset.additionalMarkupPercent)
  ) {
    return clampEstimateAdditionalMarkupPercent(preset.additionalMarkupPercent);
  }
  return getGroupEstimateAdditionalMarkupPercent(preset.groupId, groups);
}

/** Увеличивает цену и сумму по каждой позиции на `percent` %; пересчитывает итоги по помещениям и всей смете. */
export function applyAdditionalMarkupPercentToSnapshot(
  snapshot: EstimateSnapshot | null,
  percent: number
): EstimateSnapshot | null {
  if (!snapshot?.rooms?.length) return snapshot;
  const factor = 1 + clampEstimateAdditionalMarkupPercent(percent) / 100;
  if (factor <= 1) return snapshot;
  let grandTotal = 0;
  const rooms: EstimateSnapshotRoom[] = snapshot.rooms.map((room) => {
    let roomTotal = 0;
    const lines = room.lines.map((line) => {
      if (line.noMarkup) {
        roomTotal += line.amount;
        return line;
      }
      const price = line.price * factor;
      const amount = line.amount * factor;
      roomTotal += amount;
      return { ...line, price, amount };
    });
    grandTotal += roomTotal;
    return { ...room, total: roomTotal, lines };
  });
  return { total: grandTotal, rooms };
}

function formatMoneyValue(value: number): string {
  return formatMoneyWholeGrouped(value);
}

function mergeEstimateSnapshots(
  parts: Array<{ presetTitle: string; snapshot: EstimateSnapshot | null }>
): EstimateSnapshot | null {
  const rooms: EstimateSnapshotRoom[] = [];
  let total = 0;
  for (const part of parts) {
    if (!part.snapshot) continue;
    total += part.snapshot.total;
    for (const room of part.snapshot.rooms) {
      // sourceRoomIndex относится к снимку одного расчёта — в объединённом снимке пакета не нужен.
      const { sourceRoomIndex: _omit, ...roomRest } = room;
      rooms.push({
        ...roomRest,
        name: room.name,
      });
    }
  }
  if (rooms.length === 0) return null;
  return { total, rooms };
}

function formatEstimateSnapshotNotes(
  preset: ContractEstimatePreset,
  snapshot: EstimateSnapshot | null
): string {
  if (!snapshot) {
    return `Выбранный расчёт: ${preset.title} (${preset.categoryName}).`;
  }
  const lines: string[] = [];
  lines.push(`Расчёт: ${preset.title}`);
  lines.push(`Категория: ${preset.categoryName}`);
  lines.push(`Итого: ${formatMoneyValue(snapshot.total)}`);
  lines.push('');
  snapshot.rooms.forEach((room, roomIndex) => {
    lines.push(`${roomIndex + 1}. ${room.name} — ${formatMoneyValue(room.total)}`);
    room.lines.forEach((line) => {
      lines.push(
        `   - ${line.name}: ${line.quantity} ${line.unit} × ${formatMoneyValue(line.price)} = ${formatMoneyValue(line.amount)}`
      );
    });
    lines.push('');
  });
  return lines.join('\n').trim();
}

function formatCombinedEstimateNotes(
  selectedPresets: ContractEstimatePreset[],
  mergedSnapshot: EstimateSnapshot | null,
  estimateGroups: ContractEstimateGroup[]
): string {
  if (selectedPresets.length === 0) return '';
  const blocks: string[] = selectedPresets.map((preset, idx) => {
    const localSnapshot = getSnapshotForEstimateAttach(preset, estimateGroups);
    const localText = formatEstimateSnapshotNotes(preset, localSnapshot);
    return `${idx + 1}) ${localText}`;
  });
  if (!mergedSnapshot) return blocks.join('\n\n');
  return [
    `Объединённая смета (${selectedPresets.length} расч.): ${formatMoneyValue(mergedSnapshot.total)}`,
    '',
    ...blocks,
  ].join('\n');
}

type PersistedCalculatorDraftV1 = {
  v: 1;
  activeCalcId: string;
  calcs: Array<{
    id: string;
    name: string;
    collapsed: boolean;
    lines: Array<{ itemId: string; quantity: number | string }>;
  }>;
};

function draftLineQuantityPositive(raw: unknown): number | null {
  const n =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string'
        ? Number(String(raw).replace(',', '.').trim())
        : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function parseEstimateSnapshotFromDraft(draftRaw: string): EstimateSnapshot | null {
  try {
    const parsed = JSON.parse(draftRaw) as PersistedCalculatorDraftV1;
    if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.calcs)) return null;

    const rooms: EstimateSnapshotRoom[] = [];
    for (const calc of parsed.calcs) {
      const roomLines: EstimateSnapshotLine[] = [];
      for (const rawLine of calc.lines ?? []) {
        const qty = draftLineQuantityPositive(rawLine?.quantity);
        const itemId =
          rawLine?.itemId === null || rawLine?.itemId === undefined
            ? null
            : String(rawLine.itemId).trim() || null;
        if (!itemId || qty == null) continue;
        roomLines.push({
          name: `Позиция ${itemId}`,
          unit: 'ед.',
          quantity: qty,
          price: 0,
          amount: 0,
          itemId,
        });
      }
      const roomTotal = roomLines.reduce((sum, line) => sum + line.amount, 0);
      if (roomLines.length > 0) {
        rooms.push({
          name: calc.name?.trim() || 'Помещение',
          total: roomTotal,
          lines: roomLines,
        });
      }
    }

    if (rooms.length === 0) return null;
    return {
      rooms,
      total: rooms.reduce((sum, room) => sum + room.total, 0),
    };
  } catch {
    return null;
  }
}

/** Снимок с наценкой, без фильтра по объёму работ (для дерева выбора в модалке «Разделение сметы»). */
export function getBaseSnapshotWithMarkupForPreset(
  preset: ContractEstimatePreset,
  estimateGroups: ContractEstimateGroup[]
): EstimateSnapshot | null {
  return applyAdditionalMarkupPercentToSnapshot(
    preset.snapshot ?? parseEstimateSnapshotFromDraft(preset.calculatorDraft),
    getEffectiveEstimateAdditionalMarkupPercent(preset, estimateGroups)
  );
}

function filterSnapshotByWorkScopeLineKeys(
  snapshot: EstimateSnapshot | null,
  keys: string[] | null | undefined
): EstimateSnapshot | null {
  if (!snapshot?.rooms?.length) return snapshot;
  if (keys === undefined || keys === null) return snapshot;
  if (keys.length === 0) return { total: 0, rooms: [] };
  const keySet = new Set(keys);
  let grandTotal = 0;
  const rooms: EstimateSnapshotRoom[] = [];
  snapshot.rooms.forEach((room, gri) => {
    const lines = (room.lines ?? []).filter((_, li) => keySet.has(`wsl:${gri}:${li}`));
    if (lines.length === 0) return;
    const roomTotal = lines.reduce((s, ln) => s + ln.amount, 0);
    grandTotal += roomTotal;
    rooms.push({ ...room, lines, total: roomTotal, sourceRoomIndex: gri });
  });
  if (rooms.length === 0) return { total: 0, rooms: [] };
  return { total: grandTotal, rooms };
}

/** Снимок сметы для прикрепления к пакету: наценка и при необходимости только выбранные позиции (`estimateWorkScopeKeys`). */
export function getSnapshotForEstimateAttach(
  preset: ContractEstimatePreset,
  estimateGroups: ContractEstimateGroup[]
): EstimateSnapshot | null {
  const base = getBaseSnapshotWithMarkupForPreset(preset, estimateGroups);
  return filterSnapshotByWorkScopeLineKeys(base, preset.estimateWorkScopeKeys);
}

function presetObjectGroupKey(preset: ContractEstimatePreset): string {
  return preset.groupId ? preset.groupId : '__ungrouped__';
}

/**
 * Направление расчёта должно совпадать с направлением договора.
 * Расчёты без `direction` (созданные до появления поля) прикрепляются как раньше —
 * чтобы не ломать ранее созданные расчёты и их договоры.
 */
export function estimatePresetMatchesPackageDirection(
  preset: Pick<ContractEstimatePreset, 'direction'>,
  packageKind: ContractDocumentPackageKind
): boolean {
  return !preset.direction || preset.direction === packageKind;
}

/** Для product-пакетов (окна, двери, …) — расчёты карточки заказчика, привязанной к договору. */
export function isEstimatePresetForLinkedContractCustomer(
  preset: ContractEstimatePreset,
  options: {
    filterByLinkedCustomer: boolean;
    linkedCrmCustomerId: string | null | undefined;
    /** Адрес объекта из пакета — запасной матч для старых расчётов без `crmCustomerId`. */
    packageObjectAddress?: string | null | undefined;
  }
): boolean {
  if (!options.filterByLinkedCustomer) return true;
  const linkedId = options.linkedCrmCustomerId?.trim();
  if (!linkedId) return false;
  const presetCrmId = (preset.crmCustomerId ?? '').trim();
  if (presetCrmId) return presetCrmId === linkedId;

  // Legacy: расчёт сохранён с адресом, но без id карточки CRM.
  const packageAddr = (options.packageObjectAddress ?? '').trim().toLowerCase();
  const presetAddr = (preset.objectAddress ?? '').trim().toLowerCase();
  return Boolean(packageAddr && presetAddr && packageAddr === presetAddr);
}

/** Объект сметы договора: по первому прикреплённому расчёту или по полю формы до прикрепления. */
export function getContractEstimateObjectGroupKey(
  form: PackageFormData,
  presets: ContractEstimatePreset[]
): string {
  const ids = form.estimate.selectedPresetIds ?? [];
  if (ids.length > 0) {
    const p0 = presets.find((p) => p.id === ids[0]);
    if (!p0) return '';
    return presetObjectGroupKey(p0);
  }
  return (form.estimateObjectGroupKey || '').trim();
}

/** Пересчёт блока estimate + сумм договора по списку id пресетов (как в редакторе пакета). */
export function applyEstimatePresetIdsToPackageForm(
  previous: PackageFormData,
  presetIds: string[],
  presets: ContractEstimatePreset[],
  estimateGroups: ContractEstimateGroup[] = [],
  options?: ApplyEstimatePresetIdsOptions
): PackageFormData {
  const uniqueIds = [...new Set(presetIds.filter(Boolean))];
  if (uniqueIds.length === 0) {
    return detachMainPackageEstimateFromForm(previous, options?.productDirection);
  }
  const selectedPresetsRaw = uniqueIds
    .map((id) => presets.find((it) => it.id === id))
    .filter((x): x is ContractEstimatePreset => Boolean(x));
  if (selectedPresetsRaw.length === 0) {
    return detachMainPackageEstimateFromForm(previous, options?.productDirection);
  }
  const groupKey = presetObjectGroupKey(selectedPresetsRaw[0]);
  const selectedPresets = selectedPresetsRaw.filter((p) => presetObjectGroupKey(p) === groupKey);
  const coercedIds = selectedPresets.map((p) => p.id);
  if (selectedPresets.length === 0) {
    return detachMainPackageEstimateFromForm(previous, options?.productDirection);
  }
  const mergedSnapshot = mergeEstimateSnapshots(
    selectedPresets.map((preset) => ({
      presetTitle: preset.title,
      snapshot: getSnapshotForEstimateAttach(preset, estimateGroups),
    }))
  );
  const notes = formatCombinedEstimateNotes(selectedPresets, mergedSnapshot, estimateGroups);
  // Сначала обновляем смету и пересчитываем производный % рублёвой скидки от новой базы,
  // затем — суммы договора от актуального процента.
  const withEstimate: PackageFormData = {
    ...previous,
    estimateObjectGroupKey: groupKey,
    estimate: {
      ...previous.estimate,
      selectedPresetId: coercedIds[0] ?? '',
      selectedPresetIds: coercedIds,
      snapshot: mergedSnapshot,
      notes,
    },
  };
  const synced = syncPackageDiscountDerivedFields(withEstimate);
  const contractTotals = contractTotalsForEstimate(
    synced,
    mergedSnapshot,
    options?.productDirection
  );
  return {
    ...synced,
    contract: {
      ...synced.contract,
      totalAmount: contractTotals.totalAmount,
      totalAmountWords: contractTotals.totalAmountWords,
      recommendedPrepayment: contractTotals.recommendedPrepayment,
    },
  };
}

export type RecomputePackageEstimateSnapshotsOptions = {
  /**
   * Осн. смета и суммы договора зафиксированы (договор подписан): не пересобираются
   * из расчётов — смена расчёта не меняет подписанный договор. Слоты Д/с считаются как раньше.
   */
  mainEstimateLocked?: boolean;
};

/**
 * Пересчёт снимков сметы пакета после изменения самих расчётов (например, наценки):
 * осн. смета — если среди изменённых есть её расчёт, слоты Д/с — если затронуты их расчёты.
 * Подписанные и оплаченные Д/с не пересчитываются (guard внутри `applyEstimatePresetIdsToAddendumSlot`).
 */
export function recomputePackageEstimateSnapshots(
  form: PackageFormData,
  changedPresetIds: string[],
  presets: ContractEstimatePreset[],
  estimateGroups: ContractEstimateGroup[] = [],
  productDirection?: boolean,
  options?: RecomputePackageEstimateSnapshotsOptions
): PackageFormData {
  const changed = new Set(changedPresetIds.filter(Boolean));
  if (changed.size === 0) return form;
  let next = form;
  const mainIds = next.estimate.selectedPresetIds ?? [];
  if (!options?.mainEstimateLocked && mainIds.some((id) => changed.has(id))) {
    next = applyEstimatePresetIdsToPackageForm(next, mainIds, presets, estimateGroups, {
      productDirection,
    });
  }
  for (let i = 0; i < 5; i++) {
    const slot = next.addendumSlots[i];
    if (!slot) continue;
    const additional = [...(slot.selectedPresetIds ?? [])];
    if (additional.some((id) => changed.has(id))) {
      next = applyEstimatePresetIdsToAddendumSlot(
        next,
        i,
        additional,
        presets,
        estimateGroups,
        'additional'
      );
    }
    const excluded = [...(slot.excludedSelectedPresetIds ?? [])];
    if (excluded.some((id) => changed.has(id))) {
      next = applyEstimatePresetIdsToAddendumSlot(
        next,
        i,
        excluded,
        presets,
        estimateGroups,
        'excluded'
      );
    }
  }
  return next;
}

/**
 * Смета пакета к показу и печати вне редактора (отправка документов заказчику, заказ-наряд
 * к монтажу): осн. смета зафиксированного подписанного договора не пересобирается, иначе —
 * из расчётов, как в редакторе; открытые Д/с — из расчётов, подписанные и оплаченные — как сохранены.
 */
export function refreshPackageEstimateSnapshotsForRead(
  form: PackageFormData,
  presetIds: string[],
  presets: ContractEstimatePreset[],
  estimateGroups: ContractEstimateGroup[] = [],
  productDirection?: boolean
): PackageFormData {
  const mainEstimateLocked = isPackageEstimateFrozen(form);
  if (!mainEstimateLocked && (form.estimate.selectedPresetIds ?? []).length === 0) {
    return applyEstimatePresetIdsToPackageForm(form, [], presets, estimateGroups, {
      productDirection,
    });
  }
  return recomputePackageEstimateSnapshots(
    form,
    presetIds,
    presets,
    estimateGroups,
    productDirection,
    { mainEstimateLocked }
  );
}

/** Раздел Д/с, к которому прикрепляются расчёты: смета доп. работ или непроводимые работы. */
export type AddendumEstimateSectionMode = 'additional' | 'excluded';

/** Прикрепление расчётов к слоту Д/с №1…5 (без изменения сумм основного договора). */
export function applyEstimatePresetIdsToAddendumSlot(
  previous: PackageFormData,
  slotIndex0: number,
  presetIds: string[],
  presets: ContractEstimatePreset[],
  estimateGroups: ContractEstimateGroup[] = [],
  target: AddendumEstimateSectionMode = 'additional',
  /** Снятие расчёта из списка «Расчёты» и т.п.: разрешает менять слот даже при статусе SIGNED. */
  force = false,
  /**
   * Объект договора, выведенный по адресу из «Данных», — для пакетов без прикреплённого
   * счёт-заказа (договор «только со Спецификацией»). При первом прикреплении фиксируется
   * в `estimateObjectGroupKey`, как и при прикреплении к основной смете.
   */
  objectKeyOverride = ''
): PackageFormData {
  if (slotIndex0 < 0 || slotIndex0 > 4) return previous;
  const slot = previous.addendumSlots[slotIndex0];
  // Оплаченное Д/с тем более подписано: его снимок тоже не пересчитывается.
  if (!slot || (!force && (slot.status === 'SIGNED' || slot.status === 'PAID'))) return previous;

  const formObjectKey = getContractEstimateObjectGroupKey(previous, presets);
  const objectKey = formObjectKey || objectKeyOverride.trim();
  if (!objectKey) return previous;

  const uniqueIds = [...new Set(presetIds.filter(Boolean))].filter((id) => {
    const pr = presets.find((x) => x.id === id);
    return pr && presetObjectGroupKey(pr) === objectKey;
  });
  const nextSlots = [...previous.addendumSlots] as PackageFormData['addendumSlots'];

  if (uniqueIds.length === 0) {
    nextSlots[slotIndex0] = {
      ...slot,
      ...(target === 'additional'
        ? { selectedPresetIds: [], snapshot: null, notes: '' }
        : { excludedSelectedPresetIds: [], excludedSnapshot: null, excludedNotes: '' }),
    };
    return syncPackageDiscountDerivedFields({ ...previous, addendumSlots: nextSlots });
  }

  const selectedPresets = uniqueIds
    .map((id) => presets.find((it) => it.id === id))
    .filter((x): x is ContractEstimatePreset => Boolean(x));
  const mergedSnapshot = mergeEstimateSnapshots(
    selectedPresets.map((preset) => ({
      presetTitle: preset.title,
      snapshot: getSnapshotForEstimateAttach(preset, estimateGroups),
    }))
  );
  const notes = formatCombinedEstimateNotes(selectedPresets, mergedSnapshot, estimateGroups);
  nextSlots[slotIndex0] = {
    ...slot,
    ...(target === 'additional'
      ? { selectedPresetIds: uniqueIds, snapshot: mergedSnapshot, notes }
      : {
          excludedSelectedPresetIds: uniqueIds,
          excludedSnapshot: mergedSnapshot,
          excludedNotes: notes,
        }),
  };
  return syncPackageDiscountDerivedFields({
    ...previous,
    ...(formObjectKey ? null : { estimateObjectGroupKey: objectKey }),
    addendumSlots: nextSlots,
  });
}
