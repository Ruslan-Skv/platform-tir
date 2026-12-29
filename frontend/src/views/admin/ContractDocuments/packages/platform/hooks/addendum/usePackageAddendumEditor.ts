'use client';

import type { ComponentProps } from 'react';
import { useCallback, useMemo } from 'react';

import type {
  ContractDocumentPackageKind,
  ContractEstimateGroup,
  ContractEstimatePreset,
} from '@/shared/api/admin-contract-document-packages';

import { ProductAddendumTab } from '../../../families/product-like/addendum/ProductAddendumTab';
import type { ProductAddendumSpecificationLine } from '../../../families/product-like/addendum/addendumSpecification';
import { PackageAddendumEstimateBlock } from '../../editor/addendum/PackageAddendumEstimateBlock';
import {
  type AddendumEstimateSectionMode,
  applyEstimatePresetIdsToAddendumSlot,
} from '../../estimates/applyEstimatePresetIds';
import {
  addendumSlotDiscountHint,
  formatDiscountPercentShort,
  resolveContractDiscount,
  syncPackageDiscountDerivedFields,
} from '../../form/packageContractDiscount';
import { isPackageAddendumSlotRemovable } from '../../form/packageForm';
import type { PackageFormData } from '../../form/packageForm';
import {
  CONTRACT_SIGNED_REVERT_WINDOW_MS,
  PACKAGE_HUB_MODAL_TITLE,
} from '../../hub/hubModal/packageHubConstants';
import type { AddendumObjectMismatchItem } from '../estimate/addendumObjectMismatch';
import { usePackageEstimateCreateModal } from '../estimate/usePackageEstimateCreateModal';

const STATUS_REVERT_WINDOW_MS = 24 * 60 * 60 * 1000;

function isWithinRevertWindow(iso: string | null | undefined): boolean {
  if (!iso?.trim()) return false;
  const ts = Date.parse(iso.trim());
  if (!Number.isFinite(ts)) return false;
  return Date.now() - ts <= STATUS_REVERT_WINDOW_MS;
}

function isWithinMsSinceIso(iso: string | null | undefined, windowMs: number): boolean {
  if (!iso?.trim()) return false;
  const ts = Date.parse(iso.trim());
  if (!Number.isFinite(ts)) return false;
  return Date.now() - ts <= windowMs;
}

/** Список расчётов слота Д/с по разделу: смета доп. работ или непроводимые работы. */
function addendumSlotPresetIds(
  slot: PackageFormData['addendumSlots'][number] | undefined,
  mode: AddendumEstimateSectionMode
): string[] {
  const ids = mode === 'excluded' ? slot?.excludedSelectedPresetIds : slot?.selectedPresetIds;
  return [...(ids ?? [])];
}

type EstimateUsageRow = {
  packageId: string;
  packageTitle: string;
  contractNumber: string;
  contractDate: string;
};

export type UsePackageAddendumEditorOptions = {
  activeAddendumSlot: number | null;
  form: PackageFormData;
  formRef: React.MutableRefObject<PackageFormData>;
  /** До подписания договора прикрепление расчётов к д/с недоступно (подсказка вместо блока). */
  signedDocsLocked: boolean;
  isProductDirectionPackage: boolean;
  /**
   * Объект договора для списков д/с: из счёт-заказа либо выведенный по адресу объекта
   * (пакеты без прикреплённого счёт-заказа).
   */
  contractEstimateObjectKey: string;
  estimateGroups: ContractEstimateGroup[];
  estimatePresets: ContractEstimatePreset[];
  attachableAddendumEstimatePresets: ContractEstimatePreset[];
  attachableAddendumExcludedEstimatePresets: ContractEstimatePreset[];
  /** Свободные расчёты заказчика из других объектов — показываются подсказкой. */
  addendumPresetsBlockedByObject: AddendumObjectMismatchItem[];
  estimateUsageById: Map<string, EstimateUsageRow[]>;
  addendumPresetToAttach: string;
  setAddendumPresetToAttach: React.Dispatch<React.SetStateAction<string>>;
  addendumExcludedPresetToAttach: string;
  setAddendumExcludedPresetToAttach: React.Dispatch<React.SetStateAction<string>>;
  draggingAddendumEstimatePresetId: string | null;
  setDraggingAddendumEstimatePresetId: React.Dispatch<React.SetStateAction<string | null>>;
  draggingAddendumExcludedEstimatePresetId: string | null;
  setDraggingAddendumExcludedEstimatePresetId: React.Dispatch<React.SetStateAction<string | null>>;
  patchAddendumDocumentDate: (slotIndex0: number, value: string) => void;
  setForm: React.Dispatch<React.SetStateAction<PackageFormData>>;
  setDirty: React.Dispatch<React.SetStateAction<boolean>>;
  schedulePersistDebounced: () => void;
  touchPackageData: () => void;
  /** Направление договора — направление расчётов, создаваемых прямо в Д/с. */
  packageKind: ContractDocumentPackageKind;
  /** Карточка CRM заказчика договора — в расчёты, создаваемые прямо в Д/с. */
  linkedCrmCustomerId: string | null;
  /** Расчёты, прикреплённые к подписанным договорам/Д/с — правка закрыта (как в «Расчётах»). */
  lockedEstimatePresetIds: Set<string>;
  setEstimatePresets: React.Dispatch<React.SetStateAction<ContractEstimatePreset[]>>;
  setEstimateGroups: React.Dispatch<React.SetStateAction<ContractEstimateGroup[]>>;
  /**
   * Сохранение расчёта, отредактированного модалкой Д/с: пересчёт снимков открытых Д/с,
   * затронутых этим расчётом, и отложенное сохранение пакета.
   */
  onPresetEdited: (
    presetId: string,
    presets: ContractEstimatePreset[],
    groups: ContractEstimateGroup[]
  ) => void;
  /** Расчёт «только в договоре» уходит в корзину каталога расчётов (после открепления от Д/с). */
  onTrashEmbeddedPreset: (presetId: string) => void;
};

export function usePackageAddendumEditor({
  activeAddendumSlot,
  form,
  formRef,
  signedDocsLocked,
  isProductDirectionPackage,
  contractEstimateObjectKey,
  estimateGroups,
  estimatePresets,
  attachableAddendumEstimatePresets,
  attachableAddendumExcludedEstimatePresets,
  addendumPresetsBlockedByObject,
  estimateUsageById,
  addendumPresetToAttach,
  setAddendumPresetToAttach,
  addendumExcludedPresetToAttach,
  setAddendumExcludedPresetToAttach,
  draggingAddendumEstimatePresetId,
  setDraggingAddendumEstimatePresetId,
  draggingAddendumExcludedEstimatePresetId,
  setDraggingAddendumExcludedEstimatePresetId,
  patchAddendumDocumentDate,
  setForm,
  setDirty,
  schedulePersistDebounced,
  touchPackageData,
  packageKind,
  linkedCrmCustomerId,
  lockedEstimatePresetIds,
  setEstimatePresets,
  setEstimateGroups,
  onPresetEdited,
  onTrashEmbeddedPreset,
}: UsePackageAddendumEditorOptions) {
  const contractEstimateObjectLabel = useMemo(
    () =>
      contractEstimateObjectKey
        ? contractEstimateObjectKey === '__ungrouped__'
          ? 'Вне объекта'
          : (estimateGroups.find((g) => g.id === contractEstimateObjectKey)?.title ??
            contractEstimateObjectKey)
        : '',
    [contractEstimateObjectKey, estimateGroups]
  );

  /** Активное Д/с: подписанное или оплаченное не редактируется (расчёты в том числе). */
  const activeSlotIndex0 = activeAddendumSlot === null ? null : activeAddendumSlot - 1;
  const activeSlot = activeSlotIndex0 === null ? undefined : form.addendumSlots[activeSlotIndex0];
  const activeSlotReadOnly =
    !activeSlot || activeSlot.status === 'SIGNED' || activeSlot.status === 'PAID';

  const patchAddendumSlotField = useCallback(
    (slotIndex0: number, patch: Partial<PackageFormData['addendumSlots'][number]>) => {
      setForm((p) => {
        const slots = [...p.addendumSlots] as PackageFormData['addendumSlots'];
        const target = slots[slotIndex0];
        if (!target) return p;
        // Скидка Д/с, как и расчёты, фиксируется при подписании/оплате Д/с.
        const touchesDiscount =
          patch.discountType !== undefined ||
          patch.discountPercent !== undefined ||
          patch.discountAmount !== undefined;
        if (touchesDiscount && target.status !== 'OPEN') return p;
        slots[slotIndex0] = { ...target, ...patch };
        const next = syncPackageDiscountDerivedFields({ ...p, addendumSlots: slots });
        formRef.current = next;
        schedulePersistDebounced();
        setDirty(true);
        return next;
      });
    },
    [formRef, schedulePersistDebounced, setDirty, setForm]
  );

  /**
   * `override` — свежие списки пресетов/объектов для прикрепления только что созданного
   * модалкой расчёта: state контроллера обновлён в том же тике, замыкание ещё его не видит.
   */
  const applyAddendumPresetIds = useCallback(
    (
      slotIndex0: number,
      presetIds: string[],
      mode: AddendumEstimateSectionMode,
      override?: { presets: ContractEstimatePreset[]; groups: ContractEstimateGroup[] }
    ) => {
      setForm((p) => {
        const next = applyEstimatePresetIdsToAddendumSlot(
          p,
          slotIndex0,
          presetIds,
          override?.presets ?? estimatePresets,
          override?.groups ?? estimateGroups,
          mode,
          false,
          contractEstimateObjectKey
        );
        formRef.current = next;
        schedulePersistDebounced();
        setDirty(true);
        return next;
      });
    },
    [
      contractEstimateObjectKey,
      estimateGroups,
      estimatePresets,
      formRef,
      schedulePersistDebounced,
      setDirty,
      setForm,
    ]
  );

  /** Прикрепление расчёта, созданного модалкой Д/с, в конец списка раздела активного Д/с. */
  const attachCreatedPreset = useCallback(
    (
      presetId: string,
      presets: ContractEstimatePreset[],
      groups: ContractEstimateGroup[],
      mode: AddendumEstimateSectionMode
    ) => {
      if (activeSlotIndex0 === null) return;
      const current = addendumSlotPresetIds(formRef.current.addendumSlots[activeSlotIndex0], mode);
      applyAddendumPresetIds(activeSlotIndex0, [...current, presetId], mode, { presets, groups });
    },
    [activeSlotIndex0, applyAddendumPresetIds, formRef]
  );

  /**
   * Удаление расчёта «только в договоре» (создан из модалки Д/с): убирается из раздела
   * активного Д/с и уходит в корзину каталога расчётов. Открепление для таких расчётов
   * не имеет смысла — вне договора они нигде не отображаются.
   */
  const deleteEmbeddedPreset = useCallback(
    (presetId: string, mode: AddendumEstimateSectionMode) => {
      if (activeSlotIndex0 === null || activeSlotReadOnly) return;
      const preset = estimatePresets.find((it) => it.id === presetId);
      if (!preset?.embeddedInPackage) return;
      const current = addendumSlotPresetIds(formRef.current.addendumSlots[activeSlotIndex0], mode);
      applyAddendumPresetIds(
        activeSlotIndex0,
        current.filter((id) => id !== presetId),
        mode
      );
      onTrashEmbeddedPreset(presetId);
    },
    [
      activeSlotIndex0,
      activeSlotReadOnly,
      applyAddendumPresetIds,
      estimatePresets,
      formRef,
      onTrashEmbeddedPreset,
    ]
  );

  /** Модалка создания/правки небольшого расчёта прямо из разделов активного Д/с. */
  const estimateCreate = usePackageEstimateCreateModal({
    packageKind,
    target: { kind: 'addendum', locked: activeSlotReadOnly },
    form,
    linkedCrmCustomerId,
    estimatePresets,
    estimateGroups,
    contractEstimateObjectKey,
    lockedEstimatePresetIds,
    setEstimatePresets,
    setEstimateGroups,
    attachCreatedPreset,
    presetUpdated: onPresetEdited,
  });

  const unmarkAddendumSlotSigned = useCallback(
    (slotIndex0: number) => {
      setForm((p) => {
        const slots = [...p.addendumSlots] as PackageFormData['addendumSlots'];
        const cur = slots[slotIndex0];
        if (!cur || cur.status !== 'SIGNED') return p;
        if (!isWithinMsSinceIso(cur.signedAt, CONTRACT_SIGNED_REVERT_WINDOW_MS)) return p;
        // Отметка оплаты не затирается: отмена оплаты — отдельное действие.
        slots[slotIndex0] = { ...cur, status: 'OPEN', signedAt: '' };
        const next = { ...p, addendumSlots: slots };
        formRef.current = next;
        return next;
      });
      touchPackageData();
    },
    [formRef, setForm, touchPackageData]
  );

  const unmarkAddendumSlotPaid = useCallback(
    (slotIndex0: number) => {
      setForm((p) => {
        const slots = [...p.addendumSlots] as PackageFormData['addendumSlots'];
        const cur = slots[slotIndex0];
        if (!cur || cur.status !== 'PAID') return p;
        if (!isWithinRevertWindow(cur.paidAt)) return p;
        slots[slotIndex0] = { ...cur, status: 'SIGNED', paidAt: '' };
        const next = { ...p, addendumSlots: slots };
        formRef.current = next;
        return next;
      });
      touchPackageData();
    },
    [formRef, setForm, touchPackageData]
  );

  const estimateBlockProps = useMemo((): ComponentProps<
    typeof PackageAddendumEstimateBlock
  > | null => {
    if (activeAddendumSlot === null) return null;
    const slotIndex0 = activeAddendumSlot - 1;
    const slot = form.addendumSlots[slotIndex0];
    if (!slot) return null;

    const contractDiscountPercent = resolveContractDiscount(form).percent;
    return {
      slotOrdinal: activeAddendumSlot,
      slot,
      isWindowsPackage: isProductDirectionPackage,
      documentDate: form.addendumDocumentDates[slotIndex0] ?? '',
      onDocumentDateChange: (v) => patchAddendumDocumentDate(slotIndex0, v),
      workPeriodIncreaseDays: slot.workPeriodIncreaseDays ?? '',
      onWorkPeriodIncreaseDaysChange: (v) =>
        patchAddendumSlotField(slotIndex0, { workPeriodIncreaseDays: v }),
      contractDiscountLabel:
        contractDiscountPercent > 0
          ? `${formatDiscountPercentShort(contractDiscountPercent)}%`
          : 'нет',
      onSlotDiscountChange: (patch) => patchAddendumSlotField(slotIndex0, patch),
      slotDiscountHint: addendumSlotDiscountHint(form, slotIndex0),
      estimatePresets,
      contractEstimateObjectLabel,
      addendumAttachablePresets: attachableAddendumEstimatePresets,
      addendumExcludedAttachablePresets: attachableAddendumExcludedEstimatePresets,
      addendumPresetsBlockedByObject,
      presetToAttach: addendumPresetToAttach,
      setPresetToAttach: setAddendumPresetToAttach,
      excludedPresetToAttach: addendumExcludedPresetToAttach,
      setExcludedPresetToAttach: setAddendumExcludedPresetToAttach,
      onAttachPreset: () => {
        if (!addendumPresetToAttach) return;
        const pid = addendumPresetToAttach;
        const current = formRef.current.addendumSlots[slotIndex0]?.selectedPresetIds ?? [];
        applyAddendumPresetIds(slotIndex0, [...current, pid], 'additional');
        setAddendumPresetToAttach('');
      },
      onAttachExcludedPreset: () => {
        if (!addendumExcludedPresetToAttach) return;
        const pid = addendumExcludedPresetToAttach;
        const current = formRef.current.addendumSlots[slotIndex0]?.excludedSelectedPresetIds ?? [];
        applyAddendumPresetIds(slotIndex0, [...current, pid], 'excluded');
        setAddendumExcludedPresetToAttach('');
      },
      onRemovePreset: (presetId) => {
        const current = formRef.current.addendumSlots[slotIndex0]?.selectedPresetIds ?? [];
        applyAddendumPresetIds(
          slotIndex0,
          current.filter((id) => id !== presetId),
          'additional'
        );
      },
      onRemoveExcludedPreset: (presetId) => {
        const current = formRef.current.addendumSlots[slotIndex0]?.excludedSelectedPresetIds ?? [];
        applyAddendumPresetIds(
          slotIndex0,
          current.filter((id) => id !== presetId),
          'excluded'
        );
      },
      onReorderPresets: (sourceId, targetId) => {
        const ids = [...(formRef.current.addendumSlots[slotIndex0]?.selectedPresetIds ?? [])];
        const from = ids.indexOf(sourceId);
        const to = ids.indexOf(targetId);
        if (from < 0 || to < 0) return;
        const [moved] = ids.splice(from, 1);
        ids.splice(to, 0, moved);
        applyAddendumPresetIds(slotIndex0, ids, 'additional');
      },
      onReorderExcludedPresets: (sourceId, targetId) => {
        const ids = [
          ...(formRef.current.addendumSlots[slotIndex0]?.excludedSelectedPresetIds ?? []),
        ];
        const from = ids.indexOf(sourceId);
        const to = ids.indexOf(targetId);
        if (from < 0 || to < 0) return;
        const [moved] = ids.splice(from, 1);
        ids.splice(to, 0, moved);
        applyAddendumPresetIds(slotIndex0, ids, 'excluded');
      },
      estimateUsageById,
      draggingPresetId: draggingAddendumEstimatePresetId,
      setDraggingPresetId: setDraggingAddendumEstimatePresetId,
      draggingExcludedPresetId: draggingAddendumExcludedEstimatePresetId,
      setDraggingExcludedPresetId: setDraggingAddendumExcludedEstimatePresetId,
      canUnmarkSigned: isWithinMsSinceIso(slot.signedAt, CONTRACT_SIGNED_REVERT_WINDOW_MS),
      onUnmarkSigned: () => unmarkAddendumSlotSigned(slotIndex0),
      canUnmarkPaid: isWithinRevertWindow(slot.paidAt),
      onUnmarkPaid: () => unmarkAddendumSlotPaid(slotIndex0),
      estimateCreate,
      onDeleteEmbeddedPreset: deleteEmbeddedPreset,
    };
  }, [
    activeAddendumSlot,
    addendumExcludedPresetToAttach,
    addendumPresetToAttach,
    applyAddendumPresetIds,
    attachableAddendumEstimatePresets,
    attachableAddendumExcludedEstimatePresets,
    addendumPresetsBlockedByObject,
    contractEstimateObjectLabel,
    deleteEmbeddedPreset,
    draggingAddendumEstimatePresetId,
    draggingAddendumExcludedEstimatePresetId,
    estimateCreate,
    estimatePresets,
    estimateUsageById,
    form,
    isProductDirectionPackage,
    patchAddendumDocumentDate,
    patchAddendumSlotField,
    setAddendumExcludedPresetToAttach,
    setAddendumPresetToAttach,
    setDraggingAddendumEstimatePresetId,
    setDraggingAddendumExcludedEstimatePresetId,
    unmarkAddendumSlotPaid,
    unmarkAddendumSlotSigned,
    formRef,
  ]);

  const windowsAddendumTabProps = useMemo((): ComponentProps<typeof ProductAddendumTab> | null => {
    if (activeAddendumSlot === null || !estimateBlockProps) return null;
    const slotIndex0 = activeAddendumSlot - 1;
    const slot = form.addendumSlots[slotIndex0];
    if (!slot) return null;

    return {
      slotOrdinal: activeAddendumSlot,
      slot,
      contractDiscountPercent: form.contract.discountPercent,
      documentDate: form.addendumDocumentDates[slotIndex0] ?? '',
      onDocumentDateChange: (v) => patchAddendumDocumentDate(slotIndex0, v),
      workPeriodIncreaseDays: slot.workPeriodIncreaseDays ?? '',
      onWorkPeriodIncreaseDaysChange: (v) =>
        patchAddendumSlotField(slotIndex0, { workPeriodIncreaseDays: v }),
      onSpecificationAddedLinesChange: (lines: ProductAddendumSpecificationLine[]) =>
        patchAddendumSlotField(slotIndex0, { specificationAddedLines: lines }),
      onSpecificationExcludedLinesChange: (lines: ProductAddendumSpecificationLine[]) =>
        patchAddendumSlotField(slotIndex0, { specificationExcludedLines: lines }),
      estimateBlockProps: {
        ...estimateBlockProps,
        layout: 'accountOrderOnly',
      },
    };
  }, [
    activeAddendumSlot,
    estimateBlockProps,
    form.addendumDocumentDates,
    form.addendumSlots,
    form.contract.discountPercent,
    patchAddendumDocumentDate,
    patchAddendumSlotField,
  ]);

  /**
   * До подписания договора новое (пустое) д/с не оформляется — подсказка вместо блока.
   * Заполненное д/с — например, оставшееся после отмены подписания договора — остаётся
   * редактируемым, иначе его нельзя ни поправить, ни очистить для удаления вкладки.
   */
  const lockedHint =
    activeAddendumSlot !== null &&
    !signedDocsLocked &&
    isPackageAddendumSlotRemovable(form.addendumSlots[activeAddendumSlot - 1])
      ? `Прикрепление расчётов к доп. соглашению доступно после статуса «Договор подписан» в «${PACKAGE_HUB_MODAL_TITLE}».`
      : null;

  return {
    estimateBlockProps,
    windowsAddendumTabProps,
    lockedHint,
  };
}
