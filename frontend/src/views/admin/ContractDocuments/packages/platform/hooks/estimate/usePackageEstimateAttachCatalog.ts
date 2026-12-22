'use client';

import { useEffect, useMemo } from 'react';

import type {
  ContractDocumentPackageKind,
  ContractEstimateGroup,
  ContractEstimatePreset,
} from '@/shared/api/admin-contract-document-packages';

import {
  estimatePresetMatchesPackageDirection,
  getContractEstimateObjectGroupKey,
  isEstimatePresetForLinkedContractCustomer,
} from '../../estimates/applyEstimatePresetIds';
import {
  findAttachGroupKeyForPackageObjectAddress,
  normalizeAddressMatchKey,
} from '../../estimates/estimateObjectGroupSync';
import {
  getDisplayContractDate,
  getDisplayContractNumber,
} from '../../form/packageContractDisplay';
import {
  collectAddendumSlotPresetIds,
  collectEstimatePresetIdsFromPackageFormData,
  collectLockedEstimatePresetIdsFromPackageFormData,
} from '../../form/packageEstimatePresetIds';
import type { PackageFormData } from '../../form/packageForm';
import { collectAddendumPresetsBlockedByObject } from './addendumObjectMismatch';

export type PackageEstimateUsageEntry = {
  packageId: string;
  packageTitle: string;
  contractNumber: string;
  contractDate: string;
  /** Расчёт в этом пакете закрыт для изменения наценки (подписанный договор или Д/с). */
  locked: boolean;
};

export type UsePackageEstimateAttachCatalogOptions = {
  packageId: string;
  form: PackageFormData;
  /** Направление договора: расчёты другого направления не показываются для прикрепления. */
  packageKind: ContractDocumentPackageKind;
  isProductDirectionPackage: boolean;
  linkedCrmCustomerId: string | null;
  activeAddendumSlot: number | null;
  estimatePresets: ContractEstimatePreset[];
  estimateGroups: ContractEstimateGroup[];
  workspacePackages: Array<{
    id: string;
    title: string | null;
    status?: 'IN_PROGRESS' | 'CONTRACT_CONCLUDED' | 'REFUSED';
    formData: Record<string, unknown>;
  }>;
  estimateAttachGroupKey: string;
  setEstimateAttachGroupKey: React.Dispatch<React.SetStateAction<string>>;
  estimatePresetToAttach: string;
  setEstimatePresetToAttach: React.Dispatch<React.SetStateAction<string>>;
  addendumPresetToAttach: string;
  setAddendumPresetToAttach: React.Dispatch<React.SetStateAction<string>>;
  addendumExcludedPresetToAttach: string;
  setAddendumExcludedPresetToAttach: React.Dispatch<React.SetStateAction<string>>;
  setDraggingAddendumEstimatePresetId: React.Dispatch<React.SetStateAction<string | null>>;
  setDraggingAddendumExcludedEstimatePresetId: React.Dispatch<React.SetStateAction<string | null>>;
};

export function usePackageEstimateAttachCatalog({
  packageId,
  form,
  packageKind,
  isProductDirectionPackage,
  linkedCrmCustomerId,
  activeAddendumSlot,
  estimatePresets,
  estimateGroups,
  workspacePackages,
  estimateAttachGroupKey,
  setEstimateAttachGroupKey,
  estimatePresetToAttach,
  setEstimatePresetToAttach,
  addendumPresetToAttach,
  setAddendumPresetToAttach,
  addendumExcludedPresetToAttach,
  setAddendumExcludedPresetToAttach,
  setDraggingAddendumEstimatePresetId,
  setDraggingAddendumExcludedEstimatePresetId,
}: UsePackageEstimateAttachCatalogOptions) {
  const estimateUsageById = useMemo(() => {
    const map = new Map<string, PackageEstimateUsageEntry[]>();
    for (const pkg of workspacePackages) {
      const fd = (pkg.formData ?? {}) as Record<string, unknown>;
      const uniqueIds = collectEstimatePresetIdsFromPackageFormData(fd);
      if (uniqueIds.length === 0 || pkg.id === packageId) continue;
      const lockedIds = collectLockedEstimatePresetIdsFromPackageFormData(fd, pkg.status);
      const base: Omit<PackageEstimateUsageEntry, 'locked'> = {
        packageId: pkg.id,
        packageTitle: pkg.title?.trim() || `Пакет ${pkg.id.slice(0, 8)}`,
        contractNumber: getDisplayContractNumber(pkg),
        contractDate: getDisplayContractDate(pkg),
      };
      for (const presetId of uniqueIds) {
        map.set(presetId, [
          ...(map.get(presetId) ?? []),
          { ...base, locked: lockedIds.has(presetId) },
        ]);
      }
    }
    return map;
  }, [workspacePackages, packageId]);

  /**
   * Расчёты, у которых нельзя менять наценку с этой страницы (как в разделе «Расчёты»):
   * прикреплены к подписанному договору или подписанному Д/с — другому пакету или этому
   * (статус текущего пакета дополнительно учитывается через `signedDocsLocked`).
   */
  const lockedEstimatePresetIds = useMemo(() => {
    const ids = new Set<string>();
    for (const [presetId, usages] of estimateUsageById) {
      if (usages.some((u) => u.locked)) ids.add(presetId);
    }
    for (const slot of form.addendumSlots) {
      if (!slot || slot.status !== 'SIGNED') continue;
      for (const id of collectAddendumSlotPresetIds(slot)) ids.add(id);
    }
    return ids;
  }, [estimateUsageById, form.addendumSlots]);

  const packageObjectAddress = form.object?.objectAddress ?? '';

  const estimateCustomerFilter = useMemo(
    () => ({
      // Для product-пакетов заказчик обязателен; для остальных — фильтруем по заказчику,
      // когда он выбран на вкладке «Данные», чтобы не показывать чужие объекты.
      filterByLinkedCustomer: isProductDirectionPackage || Boolean(linkedCrmCustomerId?.trim()),
      linkedCrmCustomerId,
      packageObjectAddress,
    }),
    [isProductDirectionPackage, linkedCrmCustomerId, packageObjectAddress]
  );

  const attachableEstimatePresets = useMemo(() => {
    const selected = new Set(form.estimate.selectedPresetIds ?? []);
    const usedOnAddenda = new Set<string>();
    for (const sl of form.addendumSlots) {
      for (const id of sl.selectedPresetIds ?? []) {
        if (id.trim()) usedOnAddenda.add(id.trim());
      }
    }
    return estimatePresets.filter((preset) => {
      if (!estimatePresetMatchesPackageDirection(preset, packageKind)) return false;
      if (!isEstimatePresetForLinkedContractCustomer(preset, estimateCustomerFilter)) {
        return false;
      }
      if (selected.has(preset.id)) return false;
      if (usedOnAddenda.has(preset.id)) return false;
      return (estimateUsageById.get(preset.id)?.length ?? 0) === 0;
    });
  }, [
    estimatePresets,
    estimateUsageById,
    form.estimate.selectedPresetIds,
    form.addendumSlots,
    estimateCustomerFilter,
    packageKind,
  ]);

  /**
   * Свободные расчёты есть, но все другого направления — показываем подсказку
   * вместо пустого списка («расчётов нет» вводит в заблуждение).
   */
  const attachBlockedByDirectionMismatch = useMemo(() => {
    if (attachableEstimatePresets.length > 0) return false;
    const selected = new Set(form.estimate.selectedPresetIds ?? []);
    const usedOnAddenda = new Set<string>();
    for (const sl of form.addendumSlots) {
      for (const id of sl.selectedPresetIds ?? []) {
        if (id.trim()) usedOnAddenda.add(id.trim());
      }
    }
    return estimatePresets.some((preset) => {
      if (estimatePresetMatchesPackageDirection(preset, packageKind)) return false;
      if (!isEstimatePresetForLinkedContractCustomer(preset, estimateCustomerFilter)) return false;
      if (selected.has(preset.id)) return false;
      if (usedOnAddenda.has(preset.id)) return false;
      return (estimateUsageById.get(preset.id)?.length ?? 0) === 0;
    });
  }, [
    attachableEstimatePresets.length,
    estimatePresets,
    estimateUsageById,
    form.estimate.selectedPresetIds,
    form.addendumSlots,
    estimateCustomerFilter,
    packageKind,
  ]);

  /** Есть свободные расчёты с тем же адресом, но другой карточкой CRM — типичная путаница. */
  const attachBlockedByCrmMismatch = useMemo(() => {
    const linkedId = linkedCrmCustomerId?.trim() ?? '';
    if (!linkedId) return false;
    if (attachableEstimatePresets.length > 0) return false;
    const addrKey = normalizeAddressMatchKey(packageObjectAddress);
    if (!addrKey) return false;
    const selected = new Set(form.estimate.selectedPresetIds ?? []);
    return estimatePresets.some((preset) => {
      if (selected.has(preset.id)) return false;
      if ((estimateUsageById.get(preset.id)?.length ?? 0) !== 0) return false;
      if (normalizeAddressMatchKey(preset.objectAddress ?? '') !== addrKey) return false;
      const presetCrm = (preset.crmCustomerId ?? '').trim();
      return Boolean(presetCrm && presetCrm !== linkedId);
    });
  }, [
    linkedCrmCustomerId,
    attachableEstimatePresets.length,
    packageObjectAddress,
    form.estimate.selectedPresetIds,
    estimatePresets,
    estimateUsageById,
  ]);

  const contractEstimateObjectKey = useMemo(
    () => getContractEstimateObjectGroupKey(form, estimatePresets),
    [form, estimatePresets]
  );

  /**
   * Объект для списков д/с: берётся из счёт-заказа договора, а для пакетов без
   * прикреплённого счёт-заказа (договор «только со Спецификацией») выводится по адресу
   * объекта из «Данных» среди свободных расчётов заказчика этого направления.
   */
  const addendumEstimateObjectKey = useMemo(() => {
    if (contractEstimateObjectKey) return contractEstimateObjectKey;
    const candidates = estimatePresets.filter(
      (p) =>
        estimatePresetMatchesPackageDirection(p, packageKind) &&
        isEstimatePresetForLinkedContractCustomer(p, estimateCustomerFilter)
    );
    return findAttachGroupKeyForPackageObjectAddress({
      packageObjectAddress,
      attachablePresets: candidates,
      groups: estimateGroups,
    });
  }, [
    contractEstimateObjectKey,
    estimatePresets,
    packageKind,
    estimateCustomerFilter,
    packageObjectAddress,
    estimateGroups,
  ]);

  const attachEstimatePickMeta = useMemo(() => {
    const hasUngrouped = attachableEstimatePresets.some((p) => !p.groupId);
    const groupIdsWithAttachable = new Set(
      attachableEstimatePresets.map((p) => p.groupId).filter((id): id is string => Boolean(id))
    );
    const lockedKey =
      (form.estimate.selectedPresetIds?.length ?? 0) > 0 ? contractEstimateObjectKey : '';
    if (lockedKey && lockedKey !== '__ungrouped__') {
      groupIdsWithAttachable.add(lockedKey);
    }
    const groupsOrdered = [...estimateGroups]
      .filter((g) => groupIdsWithAttachable.has(g.id))
      .sort((a, b) => a.title.localeCompare(b.title, 'ru'));
    return { hasUngrouped, groupsOrdered };
  }, [
    attachableEstimatePresets,
    form.estimate.selectedPresetIds?.length,
    contractEstimateObjectKey,
    estimateGroups,
  ]);

  const attachableForSelectedGroup = useMemo(() => {
    const key =
      (form.estimate.selectedPresetIds?.length ?? 0) > 0
        ? contractEstimateObjectKey
        : estimateAttachGroupKey || contractEstimateObjectKey;
    if (!key) return [];
    if (key === '__ungrouped__') {
      return attachableEstimatePresets.filter((p) => !p.groupId);
    }
    return attachableEstimatePresets.filter((p) => p.groupId === key);
  }, [
    form.estimate.selectedPresetIds?.length,
    contractEstimateObjectKey,
    estimateAttachGroupKey,
    attachableEstimatePresets,
  ]);

  /**
   * Свободные расчёты заказчика этого направления: не в смете договора, не в Д/с и не в других
   * пакетах. Без условия по объекту — основа для списков Д/с и для подсказки «не тот объект».
   */
  const freeEstimatePresetsForCustomer = useMemo(() => {
    const usedElsewhere = new Set<string>();
    for (const id of form.estimate.selectedPresetIds ?? []) {
      if (id.trim()) usedElsewhere.add(id.trim());
    }
    form.addendumSlots.forEach((sl) => {
      for (const id of collectAddendumSlotPresetIds(sl)) {
        usedElsewhere.add(id);
      }
    });
    return estimatePresets.filter((p) => {
      if (!estimatePresetMatchesPackageDirection(p, packageKind)) return false;
      if (!isEstimatePresetForLinkedContractCustomer(p, estimateCustomerFilter)) return false;
      if (usedElsewhere.has(p.id)) return false;
      return (estimateUsageById.get(p.id)?.length ?? 0) === 0;
    });
  }, [
    form.estimate.selectedPresetIds,
    form.addendumSlots,
    estimatePresets,
    estimateUsageById,
    estimateCustomerFilter,
    packageKind,
  ]);

  const attachableAddendumEstimatePresets = useMemo(() => {
    if (activeAddendumSlot === null) return [];
    const objectKey = addendumEstimateObjectKey;
    if (!objectKey) return [];
    return freeEstimatePresetsForCustomer
      .filter((p) => (p.groupId ? p.groupId : '__ungrouped__') === objectKey)
      .slice()
      .sort((a, b) => a.title.localeCompare(b.title, 'ru'));
  }, [activeAddendumSlot, addendumEstimateObjectKey, freeEstimatePresetsForCustomer]);

  const attachableAddendumExcludedEstimatePresets = attachableAddendumEstimatePresets;

  /**
   * Свободные расчёты заказчика из других объектов: в списках Д/с их нет, хотя в разделе
   * «Расчёты» они выглядят свободными (расчёт создан с адресом из карточки CRM, а объект
   * договора зафиксирован сметой с другим адресом).
   */
  const addendumPresetsBlockedByObject = useMemo(() => {
    if (activeAddendumSlot === null) return [];
    return collectAddendumPresetsBlockedByObject({
      freePresets: freeEstimatePresetsForCustomer,
      objectKey: addendumEstimateObjectKey,
      groups: estimateGroups,
    });
  }, [
    activeAddendumSlot,
    addendumEstimateObjectKey,
    freeEstimatePresetsForCustomer,
    estimateGroups,
  ]);

  useEffect(() => {
    if (
      estimatePresetToAttach &&
      !attachableForSelectedGroup.some((p) => p.id === estimatePresetToAttach)
    ) {
      setEstimatePresetToAttach('');
    }
  }, [attachableForSelectedGroup, estimatePresetToAttach, setEstimatePresetToAttach]);

  useEffect(() => {
    if (!estimateAttachGroupKey) return;
    const { hasUngrouped, groupsOrdered } = attachEstimatePickMeta;
    if (estimateAttachGroupKey === '__ungrouped__' && !hasUngrouped) {
      setEstimateAttachGroupKey('');
      setEstimatePresetToAttach('');
    } else if (
      estimateAttachGroupKey !== '__ungrouped__' &&
      !groupsOrdered.some((g) => g.id === estimateAttachGroupKey)
    ) {
      setEstimateAttachGroupKey('');
      setEstimatePresetToAttach('');
    }
  }, [
    attachEstimatePickMeta,
    estimateAttachGroupKey,
    setEstimateAttachGroupKey,
    setEstimatePresetToAttach,
  ]);

  useEffect(() => {
    if (
      addendumPresetToAttach &&
      !attachableAddendumEstimatePresets.some((p) => p.id === addendumPresetToAttach)
    ) {
      setAddendumPresetToAttach('');
    }
  }, [attachableAddendumEstimatePresets, addendumPresetToAttach, setAddendumPresetToAttach]);

  useEffect(() => {
    if (
      addendumExcludedPresetToAttach &&
      !attachableAddendumExcludedEstimatePresets.some(
        (p) => p.id === addendumExcludedPresetToAttach
      )
    ) {
      setAddendumExcludedPresetToAttach('');
    }
  }, [
    attachableAddendumExcludedEstimatePresets,
    addendumExcludedPresetToAttach,
    setAddendumExcludedPresetToAttach,
  ]);

  useEffect(() => {
    setAddendumPresetToAttach('');
    setAddendumExcludedPresetToAttach('');
    setDraggingAddendumEstimatePresetId(null);
    setDraggingAddendumExcludedEstimatePresetId(null);
  }, [
    activeAddendumSlot,
    setAddendumPresetToAttach,
    setAddendumExcludedPresetToAttach,
    setDraggingAddendumEstimatePresetId,
    setDraggingAddendumExcludedEstimatePresetId,
  ]);

  useEffect(() => {
    if ((form.estimate.selectedPresetIds?.length ?? 0) > 0) {
      const k = contractEstimateObjectKey;
      if (k && k !== estimateAttachGroupKey) setEstimateAttachGroupKey(k);
      return;
    }
    const fromForm = (form.estimateObjectGroupKey || '').trim();
    if (fromForm) {
      if (fromForm !== estimateAttachGroupKey) setEstimateAttachGroupKey(fromForm);
      return;
    }
    // Подставляем объект по адресу из «Данных», чтобы расчёт сразу появился в списке.
    if (estimateAttachGroupKey) return;
    const fromAddress = findAttachGroupKeyForPackageObjectAddress({
      packageObjectAddress,
      attachablePresets: attachableEstimatePresets,
      groups: estimateGroups,
    });
    if (fromAddress) setEstimateAttachGroupKey(fromAddress);
  }, [
    form.estimate.selectedPresetIds,
    form.estimateObjectGroupKey,
    contractEstimateObjectKey,
    estimateAttachGroupKey,
    setEstimateAttachGroupKey,
    packageObjectAddress,
    attachableEstimatePresets,
    estimateGroups,
  ]);

  useEffect(() => {
    if (estimatePresetToAttach) return;
    if (attachableForSelectedGroup.length !== 1) return;
    setEstimatePresetToAttach(attachableForSelectedGroup[0].id);
  }, [attachableForSelectedGroup, estimatePresetToAttach, setEstimatePresetToAttach]);

  return {
    estimateUsageById,
    lockedEstimatePresetIds,
    attachableEstimatePresets,
    contractEstimateObjectKey,
    addendumEstimateObjectKey,
    attachEstimatePickMeta,
    attachableForSelectedGroup,
    attachableAddendumEstimatePresets,
    attachableAddendumExcludedEstimatePresets,
    addendumPresetsBlockedByObject,
    attachBlockedByCrmMismatch,
    attachBlockedByDirectionMismatch,
  };
}
