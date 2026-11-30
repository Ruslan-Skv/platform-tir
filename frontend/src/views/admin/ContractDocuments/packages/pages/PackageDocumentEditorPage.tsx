'use client';

import cdBase from '../../styles/base.module.css';
import cdTemplates from '../../styles/templates-library.module.css';
import { PackageDocumentEditorWorkOrdersListSurface } from '../platform/editor';
import { PackageDocumentEditorInvoicesListSurface } from '../platform/editor/chrome/PackageDocumentEditorInvoicesListSurface';
import { PackageDocumentEditorQuestionnairesListSurface } from '../platform/editor/chrome/PackageDocumentEditorQuestionnairesListSurface';
import { usePackageDocumentEditorController } from '../platform/hooks/editor/usePackageDocumentEditorController';
import { PackageDocumentEditorMainView } from '../platform/hub/hubModal/PackageDocumentEditorMainView';
import type { PackageQuestionnaireHubTabId } from '../platform/hub/questionnaires/packageQuestionnaireHubTabs';

export interface PackageDocumentEditorPageProps {
  packageId: string;
  /** Только модалка «Заказ-наряды» (вызов из списка договоров). */
  workOrdersHubListSurface?: boolean;
  workOrdersHubListSurfaceOpen?: boolean;
  onWorkOrdersHubListClose?: () => void;
  onWorkOrdersHubListUpdated?: () => void;
  /** Только модалка «Счета» (вызов из списка договоров). */
  invoicesHubListSurface?: boolean;
  invoicesHubListSurfaceOpen?: boolean;
  onInvoicesHubListClose?: () => void;
  onInvoicesHubListUpdated?: () => void;
  /** Только модалка «Анкеты» (вызов из списка договоров). */
  questionnairesHubListSurface?: boolean;
  questionnairesHubListSurfaceOpen?: boolean;
  onQuestionnairesHubListClose?: () => void;
  onQuestionnairesHubListUpdated?: () => void;
  /** Вкладка «Анкет» при вызове из списка (напоминание из таймлайна хаба). */
  questionnairesHubListSurfaceTab?: PackageQuestionnaireHubTabId;
}

export function PackageDocumentEditorPage(props: PackageDocumentEditorPageProps) {
  const {
    loading,
    workOrdersHubListSurface,
    invoicesHubListSurface,
    questionnairesHubListSurface,
    workOrdersListSurfaceProps,
    invoicesListSurfaceProps,
    questionnairesListSurfaceProps,
    mainViewProps,
  } = usePackageDocumentEditorController(props);

  if (workOrdersHubListSurface) {
    return (
      <PackageDocumentEditorWorkOrdersListSurface
        loading={loading}
        {...workOrdersListSurfaceProps}
      />
    );
  }

  if (invoicesHubListSurface) {
    return <PackageDocumentEditorInvoicesListSurface {...invoicesListSurfaceProps} />;
  }

  if (questionnairesHubListSurface) {
    return <PackageDocumentEditorQuestionnairesListSurface {...questionnairesListSurfaceProps} />;
  }

  if (loading) {
    return (
      <div className={cdBase.page}>
        <p className={cdTemplates.hint}>Загрузка…</p>
      </div>
    );
  }

  return <PackageDocumentEditorMainView {...mainViewProps} />;
}
