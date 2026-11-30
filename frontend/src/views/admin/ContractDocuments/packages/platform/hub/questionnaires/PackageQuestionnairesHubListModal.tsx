'use client';

import { PackageDocumentEditorPage } from '../../../pages/PackageDocumentEditorPage';

export type PackageQuestionnairesHubListModalProps = {
  packageId: string;
  isOpen: boolean;
  onClose: () => void;
  onUpdated?: () => void;
};

/** Анкеты из списка договоров: загрузка пакета и модалка hub без UI редактора. */
export function PackageQuestionnairesHubListModal({
  packageId,
  isOpen,
  onClose,
  onUpdated,
}: PackageQuestionnairesHubListModalProps) {
  return (
    <PackageDocumentEditorPage
      packageId={packageId}
      questionnairesHubListSurface
      questionnairesHubListSurfaceOpen={isOpen}
      onQuestionnairesHubListClose={onClose}
      onQuestionnairesHubListUpdated={onUpdated}
    />
  );
}
