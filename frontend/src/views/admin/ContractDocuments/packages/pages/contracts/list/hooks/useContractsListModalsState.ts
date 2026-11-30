import { useMemo, useState } from 'react';

import type {
  ContractDocumentPackage,
  ContractDocumentPackageKind,
} from '@/shared/api/admin-contract-document-packages';

import type { PackageQuestionnaireHubTabId } from '../../../../platform/hub/questionnaires/packageQuestionnaireHubTabs';
import type { ContractsListActPhotoItem } from '../contractsListActPhotos';

export function useContractsListModalsState() {
  const [creating, setCreating] = useState(false);
  const [createDirectionModalOpen, setCreateDirectionModalOpen] = useState(false);
  const [createDirectionBusyKind, setCreateDirectionBusyKind] =
    useState<ContractDocumentPackageKind | null>(null);
  const [copyingPackageId, setCopyingPackageId] = useState<string | null>(null);
  const [deletingPackageId, setDeletingPackageId] = useState<string | null>(null);
  const [packagePendingDelete, setPackagePendingDelete] = useState<ContractDocumentPackage | null>(
    null
  );
  /** Идёт отмена подписания (busy) — только супер-админ. */
  const [revertSigningPackageId, setRevertSigningPackageId] = useState<string | null>(null);
  const [packagePendingRevertSign, setPackagePendingRevertSign] =
    useState<ContractDocumentPackage | null>(null);
  const [trashOpen, setTrashOpen] = useState(false);
  const [packageHubPackageId, setPackageHubPackageId] = useState<string | null>(null);
  const [invoicesHubPackageId, setInvoicesHubPackageId] = useState<string | null>(null);
  const [workOrdersHubPackageId, setWorkOrdersHubPackageId] = useState<string | null>(null);
  const [questionnairesHubPackageId, setQuestionnairesHubPackageId] = useState<string | null>(null);
  /** Вкладка «Анкет» для следующего открытия из списка (напоминание из таймлайна хаба). */
  const [questionnairesHubPreferredTab, setQuestionnairesHubPreferredTab] =
    useState<PackageQuestionnaireHubTabId>('questionnaire1');
  const [customerSharePackageId, setCustomerSharePackageId] = useState<string | null>(null);
  const [remoteSigningPackageId, setRemoteSigningPackageId] = useState<string | null>(null);
  const [actPhotosModal, setActPhotosModal] = useState<{
    items: ContractsListActPhotoItem[];
    contractLabel: string;
  } | null>(null);

  const actionsBusy = useMemo(
    () =>
      creating ||
      copyingPackageId !== null ||
      deletingPackageId !== null ||
      revertSigningPackageId !== null,
    [creating, copyingPackageId, deletingPackageId, revertSigningPackageId]
  );

  return {
    creating,
    setCreating,
    createDirectionModalOpen,
    setCreateDirectionModalOpen,
    createDirectionBusyKind,
    setCreateDirectionBusyKind,
    copyingPackageId,
    setCopyingPackageId,
    deletingPackageId,
    setDeletingPackageId,
    packagePendingDelete,
    setPackagePendingDelete,
    revertSigningPackageId,
    setRevertSigningPackageId,
    packagePendingRevertSign,
    setPackagePendingRevertSign,
    trashOpen,
    setTrashOpen,
    packageHubPackageId,
    setPackageHubPackageId,
    invoicesHubPackageId,
    setInvoicesHubPackageId,
    workOrdersHubPackageId,
    setWorkOrdersHubPackageId,
    questionnairesHubPackageId,
    setQuestionnairesHubPackageId,
    questionnairesHubPreferredTab,
    setQuestionnairesHubPreferredTab,
    customerSharePackageId,
    setCustomerSharePackageId,
    remoteSigningPackageId,
    setRemoteSigningPackageId,
    actPhotosModal,
    setActPhotosModal,
    actionsBusy,
  };
}

export type ContractsListModalsState = ReturnType<typeof useContractsListModalsState>;
