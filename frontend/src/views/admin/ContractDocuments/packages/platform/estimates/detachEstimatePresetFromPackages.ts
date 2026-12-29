import type {
  ContractEstimateGroup,
  ContractEstimatePreset,
} from '@/shared/api/admin-contract-document-packages';
import {
  getContractDocumentPackage,
  updateContractDocumentPackage,
} from '@/shared/api/admin-contract-document-packages';

import { isProductDirectionPackageKind } from '../../config/productDirectionPackageKind';
import { buildPersistedFormData, mergeFormDataFromStorage } from '../form/formDataTemplateStorage';
import { parseLinkedCrmCustomerIdFromFormData } from '../questionnaires/crmManagerQuestionnaire1';
import {
  applyEstimatePresetIdsToAddendumSlot,
  applyEstimatePresetIdsToPackageForm,
} from './applyEstimatePresetIds';
import { isPackageEstimateFrozen } from './estimateFreeze';

function normalizedEstimateIdsFromForm(form: {
  estimate: { selectedPresetIds?: string[]; selectedPresetId?: string };
}): string[] {
  return [
    ...new Set([
      ...(Array.isArray(form.estimate.selectedPresetIds)
        ? form.estimate.selectedPresetIds.filter(
            (x): x is string => typeof x === 'string' && x.trim().length > 0
          )
        : []),
      ...(form.estimate.selectedPresetId?.trim() ? [form.estimate.selectedPresetId.trim()] : []),
    ]),
  ];
}

/** Убирает пресет из сметы пакета и сохраняет пакет на сервер. */
export async function persistPackageAfterRemovingEstimatePreset(
  packageId: string,
  presetIdToRemove: string,
  presets: ContractEstimatePreset[],
  estimateGroups: ContractEstimateGroup[] = []
): Promise<void> {
  const row = await getContractDocumentPackage(packageId);
  const { form, templateOverrides, templatePresetIds } = mergeFormDataFromStorage(row.formData);
  const nextIds = normalizedEstimateIdsFromForm(form).filter((id) => id !== presetIdToRemove);
  // Осн. смета зафиксированного подписанного договора не пересобирается из расчётов:
  // расчёт убирается только из неподписанных Д/с.
  let nextForm = isPackageEstimateFrozen(form)
    ? form
    : applyEstimatePresetIdsToPackageForm(form, nextIds, presets, estimateGroups, {
        productDirection: isProductDirectionPackageKind(row.kind),
      });
  for (let i = 0; i < 5; i++) {
    const slot = nextForm.addendumSlots[i];
    const add = [...(slot.selectedPresetIds ?? [])].filter((id) => id !== presetIdToRemove);
    const exc = [...(slot.excludedSelectedPresetIds ?? [])].filter((id) => id !== presetIdToRemove);
    if (
      add.length === (slot.selectedPresetIds?.length ?? 0) &&
      exc.length === (slot.excludedSelectedPresetIds?.length ?? 0)
    ) {
      continue;
    }
    nextForm = applyEstimatePresetIdsToAddendumSlot(
      nextForm,
      i,
      add,
      presets,
      estimateGroups,
      'additional',
      true
    );
    nextForm = applyEstimatePresetIdsToAddendumSlot(
      nextForm,
      i,
      exc,
      presets,
      estimateGroups,
      'excluded',
      true
    );
  }
  // Привязка к карточке клиента — служебный ключ: без него сохранение её затирает.
  const linkedCrmCustomerId = parseLinkedCrmCustomerIdFromFormData(row.formData);
  const formData = buildPersistedFormData(nextForm, templateOverrides, templatePresetIds, {
    linkedCrmCustomerId,
  });
  await updateContractDocumentPackage(packageId, {
    title: row.title?.trim() || null,
    formData,
    recordVersion: false,
  });
}
