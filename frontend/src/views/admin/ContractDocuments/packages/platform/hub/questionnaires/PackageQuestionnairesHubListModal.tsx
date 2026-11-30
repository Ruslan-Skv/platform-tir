'use client';

import { PackageDocumentEditorPage } from '../../../pages/PackageDocumentEditorPage';
import type { PackageQuestionnaireHubTabId } from './packageQuestionnaireHubTabs';

export type PackageQuestionnairesHubListModalProps = {
  packageId: string;
  isOpen: boolean;
  onClose: () => void;
  onUpdated?: () => void;
  /** Вкладка, на которой открыть анкеты (напоминание из таймлайна хаба). */
  preferredTab?: PackageQuestionnaireHubTabId;
};

/** Анкеты из списка договоров: загрузка пакета и модалка hub без UI редактора. */
export function PackageQuestionnairesHubListModal({
  packageId,
  isOpen,
  onClose,
  onUpdated,
  preferredTab,
}: PackageQuestionnairesHubListModalProps) {
  return (
    <PackageDocumentEditorPage
      packageId={packageId}
      questionnairesHubListSurface
      questionnairesHubListSurfaceOpen={isOpen}
      questionnairesHubListSurfaceTab={preferredTab}
      onQuestionnairesHubListClose={onClose}
      onQuestionnairesHubListUpdated={onUpdated}
    />
  );
}
