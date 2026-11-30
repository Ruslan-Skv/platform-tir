'use client';

import type { ContractDocumentPackageKind } from '@/shared/api/admin-contract-document-packages';

import type {
  PackageFormData,
  PackageManagerQuestionnaire1Block,
  PackagePostWorkQuestionnaire2Block,
} from '../../form/packageForm';
import { PackageQuestionnairesHubModal } from '../../hub/questionnaires/PackageQuestionnairesHubModal';
import type { PackageQuestionnaireHubTabId } from '../../hub/questionnaires/packageQuestionnaireHubTabs';

export type PackageDocumentEditorQuestionnairesListSurfaceProps = {
  loading: boolean;
  questionnairesHubOpen: boolean;
  questionnairesHubPanelTab: PackageQuestionnaireHubTabId;
  onQuestionnairesHubPanelTabChange: (tab: PackageQuestionnaireHubTabId) => void;
  onCloseQuestionnairesHub: () => void;
  form: PackageFormData;
  packageKind: ContractDocumentPackageKind;
  linkedCrmCustomerId: string | null;
  headerContractNumberLabel: string;
  headerContractConcludedDateLabel: string | null;
  /** Есть несохранённые изменения анкет — кнопка «Сохранить» активна. */
  unsavedChanges: boolean;
  /** Идёт сохранение по кнопке «Сохранить» анкет. */
  saving: boolean;
  /** Немедленно сохранить анкеты, не дожидаясь автосохранения. */
  onSaveQuestionnaires: () => void;
  onPatchManagerQuestionnaire1: (patch: Partial<PackageManagerQuestionnaire1Block>) => void;
  onToggleManagerQuestionnaire1Traffic: (id: string) => void;
  onToggleManagerQuestionnaire1WhyChosen: (id: string) => void;
  onToggleManagerQuestionnaire1Need: (id: string) => void;
  onPatchPostWorkQuestionnaire2: (patch: Partial<PackagePostWorkQuestionnaire2Block>) => void;
};

/** Анкеты из списка договоров: загрузка пакета и модалка без UI редактора. */
export function PackageDocumentEditorQuestionnairesListSurface({
  loading,
  questionnairesHubOpen,
  questionnairesHubPanelTab,
  onQuestionnairesHubPanelTabChange,
  onCloseQuestionnairesHub,
  form,
  packageKind,
  linkedCrmCustomerId,
  headerContractNumberLabel,
  headerContractConcludedDateLabel,
  unsavedChanges,
  saving,
  onSaveQuestionnaires,
  onPatchManagerQuestionnaire1,
  onToggleManagerQuestionnaire1Traffic,
  onToggleManagerQuestionnaire1WhyChosen,
  onToggleManagerQuestionnaire1Need,
  onPatchPostWorkQuestionnaire2,
}: PackageDocumentEditorQuestionnairesListSurfaceProps) {
  return (
    <PackageQuestionnairesHubModal
      isOpen={questionnairesHubOpen && !loading}
      onClose={onCloseQuestionnairesHub}
      panelTab={questionnairesHubPanelTab}
      onPanelTabChange={onQuestionnairesHubPanelTabChange}
      form={form}
      packageKind={packageKind}
      headerContractNumberLabel={headerContractNumberLabel}
      headerContractDateLabel={headerContractConcludedDateLabel ?? undefined}
      linkedCrmCustomerId={linkedCrmCustomerId}
      unsavedChanges={unsavedChanges}
      saving={saving}
      onSave={onSaveQuestionnaires}
      onPatchManagerQuestionnaire1={onPatchManagerQuestionnaire1}
      onToggleManagerQuestionnaire1Traffic={onToggleManagerQuestionnaire1Traffic}
      onToggleManagerQuestionnaire1WhyChosen={onToggleManagerQuestionnaire1WhyChosen}
      onToggleManagerQuestionnaire1Need={onToggleManagerQuestionnaire1Need}
      onPatchPostWorkQuestionnaire2={onPatchPostWorkQuestionnaire2}
    />
  );
}
