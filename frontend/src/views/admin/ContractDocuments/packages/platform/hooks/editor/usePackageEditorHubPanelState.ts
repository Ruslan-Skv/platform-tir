import { useEffect, useState } from 'react';

import type { PackageQuestionnaireHubTabId } from '../../hub/questionnaires/packageQuestionnaireHubTabs';
import type { PackageWorkOrderHubTabId } from '../../hub/workOrders/packageWorkOrderHubTabs';

export type UsePackageEditorHubPanelStateOptions = {
  workOrdersHubListSurface?: boolean;
  workOrdersHubListSurfaceOpen?: boolean;
  invoicesHubListSurface?: boolean;
  invoicesHubListSurfaceOpen?: boolean;
  questionnairesHubListSurface?: boolean;
  questionnairesHubListSurfaceOpen?: boolean;
  /** Вкладка «Анкет» при вызове из списка (напоминание из таймлайна хаба). */
  questionnairesHubListSurfaceTab?: PackageQuestionnaireHubTabId;
};

export function usePackageEditorHubPanelState({
  workOrdersHubListSurface = false,
  workOrdersHubListSurfaceOpen = false,
  invoicesHubListSurface = false,
  invoicesHubListSurfaceOpen = false,
  questionnairesHubListSurface = false,
  questionnairesHubListSurfaceOpen = false,
  questionnairesHubListSurfaceTab,
}: UsePackageEditorHubPanelStateOptions = {}) {
  const [packageHubOpen, setPackageHubOpen] = useState(false);
  const [invoicesHubOpen, setInvoicesHubOpen] = useState(
    invoicesHubListSurface ? invoicesHubListSurfaceOpen : false
  );
  const [paymentInvoiceCount, setPaymentInvoiceCount] = useState(0);
  const [workOrdersHubOpen, setWorkOrdersHubOpen] = useState(
    workOrdersHubListSurface ? workOrdersHubListSurfaceOpen : false
  );
  const [workOrdersHubPanelTab, setWorkOrdersHubPanelTab] =
    useState<PackageWorkOrderHubTabId>('workOrder');
  const [questionnairesHubOpen, setQuestionnairesHubOpen] = useState(
    questionnairesHubListSurface ? questionnairesHubListSurfaceOpen : false
  );
  const [questionnairesHubPanelTab, setQuestionnairesHubPanelTab] =
    useState<PackageQuestionnaireHubTabId>(questionnairesHubListSurfaceTab ?? 'questionnaire1');
  const [customerShareOpen, setCustomerShareOpen] = useState(false);
  const [remoteSigningOpen, setRemoteSigningOpen] = useState(false);

  useEffect(() => {
    if (!invoicesHubListSurface) return;
    setInvoicesHubOpen(invoicesHubListSurfaceOpen);
  }, [invoicesHubListSurface, invoicesHubListSurfaceOpen]);

  useEffect(() => {
    if (!workOrdersHubListSurface) return;
    setWorkOrdersHubOpen(workOrdersHubListSurfaceOpen);
  }, [workOrdersHubListSurface, workOrdersHubListSurfaceOpen]);

  useEffect(() => {
    if (!questionnairesHubListSurface) return;
    setQuestionnairesHubOpen(questionnairesHubListSurfaceOpen);
  }, [questionnairesHubListSurface, questionnairesHubListSurfaceOpen]);

  useEffect(() => {
    if (!questionnairesHubListSurface || !questionnairesHubListSurfaceTab) return;
    setQuestionnairesHubPanelTab(questionnairesHubListSurfaceTab);
  }, [questionnairesHubListSurface, questionnairesHubListSurfaceTab]);

  return {
    packageHubOpen,
    setPackageHubOpen,
    invoicesHubOpen,
    setInvoicesHubOpen,
    paymentInvoiceCount,
    setPaymentInvoiceCount,
    workOrdersHubOpen,
    setWorkOrdersHubOpen,
    workOrdersHubPanelTab,
    setWorkOrdersHubPanelTab,
    questionnairesHubOpen,
    setQuestionnairesHubOpen,
    questionnairesHubPanelTab,
    setQuestionnairesHubPanelTab,
    customerShareOpen,
    setCustomerShareOpen,
    remoteSigningOpen,
    setRemoteSigningOpen,
  };
}
