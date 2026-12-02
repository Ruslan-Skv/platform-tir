'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  type ContractDocumentPackageKind,
  type ContractEstimateGroup,
  type ContractEstimatePreset,
  getContractDocumentPackageInstallerSheetDates,
} from '@/shared/api/admin-contract-document-packages';
import type { InstallerMaster } from '@/shared/api/admin-crm';
import {
  type InstallationSchedule,
  getInstallationSchedulesByPackage,
} from '@/shared/api/crm/admin-installation-schedules';

import {
  formatInstallerGradeShort,
  formatInstallerNameShort,
  formatMoneyRubShort,
} from '../../editor/shared/finalEstimateSummary';
import { buildPackageTemplatePreviewHtml } from '../../editor/template/buildPackageTemplatePreviewHtml';
import type { EstimateEmbedSection } from '../../estimates/packageEstimateDocPrintEmbedHtml';
import type { PackageDocumentTemplateTabId } from '../../form/formDataTemplateStorage';
import type { PackageFormData } from '../../form/packageForm';
import type { PackageWorkOrderHubContextValue } from '../../hub/workOrders/PackageWorkOrderHubContext';
import type { PackageDocumentTabId } from '../../tabs/packageDocumentTabs';
import { pickLinkedInstallationSchedule } from '../../workOrders/workOrderInstallationMeta';
import { usePackageContractInstallers } from '../contract/usePackageContractInstallers';
import { usePackageFinalEstimateWorkOrders } from '../estimate/usePackageFinalEstimateWorkOrders';

export type UsePackageWorkOrderHubContextOptions = {
  packageId: string;
  packageKind: ContractDocumentPackageKind;
  isProductDirectionPackage: boolean;
  windowsWorkOrderMarkupPercent: number;
  /** Стоимость одного угла в заказ-наряде потолков, ₽; null — не задана, блок «Углы» не добавляется. */
  ceilingsWorkOrderCornerPrice?: number | null;
  form: PackageFormData;
  setForm: React.Dispatch<React.SetStateAction<PackageFormData>>;
  touchPackageData: () => void;
  contractInstallers: InstallerMaster[];
  activeInstallerId: string;
  setActiveInstallerId: (installerId: string) => void;
  activeFinalWorkOrderDocId: string;
  setActiveFinalWorkOrderDocId: (id: string) => void;
  selectedEstimateSections: EstimateEmbedSection[];
  estimateAppendixContractRef: { num: string; date: string };
  estimatePresets: ContractEstimatePreset[];
  estimateGroups: ContractEstimateGroup[];
  templateOverrides: Partial<Record<PackageDocumentTemplateTabId, string>>;
  resolveTemplateHtml: (tab: PackageDocumentTemplateTabId) => string;
  updateWorkOrder: <K extends keyof PackageFormData['workOrder']>(
    key: K,
    value: PackageFormData['workOrder'][K]
  ) => void;
};

/** Даты ведомостей, пока они не загружены (пустой словарь — стабильная ссылка для мемо). */
const EMPTY_INSTALLER_SHEET_DATES: Record<string, string> = {};

export function usePackageWorkOrderHubContext(options: UsePackageWorkOrderHubContextOptions) {
  const {
    packageId,
    packageKind,
    isProductDirectionPackage,
    windowsWorkOrderMarkupPercent,
    ceilingsWorkOrderCornerPrice,
    form,
    setForm,
    touchPackageData,
    contractInstallers,
    activeInstallerId,
    setActiveInstallerId,
    activeFinalWorkOrderDocId,
    setActiveFinalWorkOrderDocId,
    selectedEstimateSections,
    estimateAppendixContractRef,
    estimatePresets,
    estimateGroups,
    templateOverrides,
    resolveTemplateHtml,
    updateWorkOrder,
  } = options;

  /**
   * Даты самых ранних ведомостей мастеров по договору — запасная дата разряда для старых
   * назначений, где дата прикрепления к заказ-наряду не записана (тот же расчёт, что на бэкенде).
   */
  const [installerSheetDates, setInstallerSheetDates] = useState<Record<string, string>>(
    EMPTY_INSTALLER_SHEET_DATES
  );

  useEffect(() => {
    if (!packageId.trim()) {
      setInstallerSheetDates(EMPTY_INSTALLER_SHEET_DATES);
      return;
    }
    let cancelled = false;
    void getContractDocumentPackageInstallerSheetDates(packageId)
      .then((dates) => {
        if (!cancelled) setInstallerSheetDates(dates);
      })
      .catch(() => {
        if (!cancelled) setInstallerSheetDates(EMPTY_INSTALLER_SHEET_DATES);
      });
    return () => {
      cancelled = true;
    };
  }, [packageId]);

  const installers = usePackageContractInstallers({
    packageKind,
    contractInstallers,
    installerSheetDates,
    form,
    setForm,
    activeInstallerId,
    setActiveInstallerId,
    touchPackageData,
  });

  const finalEstimate = usePackageFinalEstimateWorkOrders({
    form,
    selectedEstimateSections,
    isProductDirectionPackage,
    windowsWorkOrderMarkupPercent,
    ceilingsWorkOrderCornerPrice,
    selectedInstallers: installers.selectedInstallers,
    selectedInstallersById: installers.selectedInstallersById,
    installerGradesById: installers.installerGradesById,
    activeFinalWorkOrderDocId,
    setActiveFinalWorkOrderDocId,
  });

  const getTemplatePreviewHtml = useCallback(
    (tab: PackageDocumentTabId): string =>
      buildPackageTemplatePreviewHtml(tab, {
        form,
        packageKind,
        windowsWorkOrderMarkupPercent,
        ceilingsWorkOrderCornerPrice,
        estimatePresets,
        estimateGroups,
        templateOverrides,
        resolveTemplateHtml,
      }),
    [
      form,
      packageKind,
      windowsWorkOrderMarkupPercent,
      ceilingsWorkOrderCornerPrice,
      estimatePresets,
      estimateGroups,
      templateOverrides,
      resolveTemplateHtml,
    ]
  );

  const [linkedInstallationSchedule, setLinkedInstallationSchedule] =
    useState<InstallationSchedule | null>(null);

  useEffect(() => {
    if (!packageId.trim()) {
      setLinkedInstallationSchedule(null);
      return;
    }
    let cancelled = false;
    void getInstallationSchedulesByPackage(packageId)
      .then((rows) => {
        if (!cancelled) setLinkedInstallationSchedule(pickLinkedInstallationSchedule(rows));
      })
      .catch(() => {
        if (!cancelled) setLinkedInstallationSchedule(null);
      });
    return () => {
      cancelled = true;
    };
  }, [packageId]);

  const workOrderHubContextValue = useMemo((): PackageWorkOrderHubContextValue => {
    return {
      packageKind,
      isWindowsPackage: isProductDirectionPackage,
      windowsWorkOrderMarkupPercent,
      ceilingsWorkOrderCornerPrice,
      form,
      updateWorkOrder,
      getTemplatePreviewHtml,
      contractInstallers: installers.installersForContract,
      selectedInstallers: installers.selectedInstallers,
      selectedInstallersById: installers.selectedInstallersById,
      /** Разряд прикреплённых мастеров в этом договоре — на дату прикрепления к заказ-наряду. */
      installerGradesById: installers.installerGradesById,
      setInstallerGradeOverride: installers.setInstallerGradeOverride,
      activeInstallerId,
      addInstallerToContract: installers.addInstallerToContract,
      removeInstallerFromContract: installers.removeInstallerFromContract,
      setActiveInstallerId,
      activateOrToggleInstaller: installers.activateOrToggleInstaller,
      assignInstallerToFinalEstimateRow: installers.assignInstallerToFinalEstimateRow,
      assignInstallerToFinalEstimateRows: installers.assignInstallerToFinalEstimateRows,
      interactiveFinalEstimateSections: finalEstimate.interactiveFinalEstimateSections,
      unassignedInteractiveRowsCount: finalEstimate.unassignedInteractiveRowsCount,
      activeFinalWorkOrderDocId,
      setActiveFinalWorkOrderDocId,
      finalWorkOrderComputed: finalEstimate.finalWorkOrderComputed,
      finalWorkOrderCategorySections: finalEstimate.finalWorkOrderCategorySections,
      perInstallerWorkOrders: finalEstimate.perInstallerWorkOrders,
      activeInstallerWorkOrder: finalEstimate.activeInstallerWorkOrder,
      estimateAppendixContractRef,
      packageId,
      linkedInstallationSchedule,
      /** Заказ-наряд: с копейками (количества м² и суммы); округление до целых рублей — в сметах и договорах. */
      formatMoneyValue: (value: number) => value.toFixed(2).replace('.', ','),
      formatMoneyRubShort,
      formatInstallerNameShort,
      formatInstallerGradeShort: (grade: string | null | undefined) =>
        formatInstallerGradeShort(grade ?? ''),
    };
  }, [
    packageKind,
    isProductDirectionPackage,
    windowsWorkOrderMarkupPercent,
    ceilingsWorkOrderCornerPrice,
    form,
    updateWorkOrder,
    getTemplatePreviewHtml,
    installers,
    activeInstallerId,
    setActiveInstallerId,
    finalEstimate,
    activeFinalWorkOrderDocId,
    setActiveFinalWorkOrderDocId,
    estimateAppendixContractRef,
    packageId,
    linkedInstallationSchedule,
  ]);

  return {
    workOrderHubContextValue,
    getTemplatePreviewHtml,
    ...installers,
    ...finalEstimate,
  };
}
