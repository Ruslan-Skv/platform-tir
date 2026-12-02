'use client';

import { PaperAirplaneIcon, PrinterIcon, XMarkIcon } from '@heroicons/react/24/outline';

import { useState } from 'react';

import { useAuth } from '@/features/auth/context/AuthContext';
import type { ContractDocumentPackageKind } from '@/shared/api/admin-contract-document-packages';
import { Modal } from '@/shared/ui/Modal';

import cdBase from '../../../../styles/base.module.css';
import cdChrome from '../../../../styles/editor-chrome.module.css';
import cdInteractiveEstimate from '../../../../styles/interactive-estimate.module.css';
import cdProduct from '../../../../styles/product-package.module.css';
import { isProductDirectionPackageKind } from '../../../config/productDirectionPackageKind';
import {
  isPackageWorkOrderShareableHubTab,
  printPackageWorkOrderHubTab,
} from '../../workOrders/packageWorkOrderHubPrint';
import { PackageInstallerContractGradesModal } from './PackageInstallerContractGradesModal';
import {
  type PackageWorkOrderHubContextValue,
  PackageWorkOrderHubProvider,
  usePackageWorkOrderHub,
} from './PackageWorkOrderHubContext';
import { PackageWorkOrderShareModal } from './PackageWorkOrderShareModal';
import hubStyles from './PackageWorkOrdersHubModal.module.css';
import { PackageWorkOrdersHubPanels } from './PackageWorkOrdersHubPanels';
import {
  type PackageWorkOrderHubTabId,
  formatPackageWorkOrderHubModalTitle,
  packageWorkOrderHubTabLabel,
  packageWorkOrderHubTabsForPackage,
} from './packageWorkOrderHubTabs';

export type PackageWorkOrdersHubModalProps = {
  isOpen: boolean;
  onClose: () => void;
  panelTab: PackageWorkOrderHubTabId;
  onPanelTabChange: (tab: PackageWorkOrderHubTabId) => void;
  addendumSlotCount: number;
  packageKind?: ContractDocumentPackageKind;
  unassignedInteractiveRowsCount: number;
  headerContractNumberLabel?: string;
  headerContractDateLabel?: string;
  loading?: boolean;
  error?: string | null;
  workOrderHubContextValue?: PackageWorkOrderHubContextValue | null;
};

function PackageWorkOrdersHubModalTitle({
  headerContractNumberLabel,
  headerContractDateLabel,
  onClose,
}: {
  headerContractNumberLabel?: string;
  headerContractDateLabel?: string;
  onClose: () => void;
}) {
  return (
    <div className={hubStyles.modalHeaderRow}>
      <span className={hubStyles.modalHeaderTitle}>
        {formatPackageWorkOrderHubModalTitle(headerContractNumberLabel, headerContractDateLabel)}
      </span>
      <div className={hubStyles.modalHeaderActions}>
        <button
          type="button"
          className={hubStyles.headerIconBtn}
          onClick={onClose}
          aria-label="Закрыть модальное окно"
        >
          <XMarkIcon className={hubStyles.headerIcon} aria-hidden />
        </button>
      </div>
    </div>
  );
}

function PackageWorkOrdersHubReadyBody({
  panelTab,
  onPanelTabChange,
  addendumSlotCount,
  packageKind,
  unassignedInteractiveRowsCount,
}: {
  panelTab: PackageWorkOrderHubTabId;
  onPanelTabChange: (tab: PackageWorkOrderHubTabId) => void;
  addendumSlotCount: number;
  packageKind: ContractDocumentPackageKind;
  unassignedInteractiveRowsCount: number;
}) {
  const hubCtx = usePackageWorkOrderHub();
  const hubTabs = packageWorkOrderHubTabsForPackage(addendumSlotCount, packageKind);
  const [shareOpen, setShareOpen] = useState(false);
  const [gradesOpen, setGradesOpen] = useState(false);
  const { user } = useAuth();
  // Разряды мастеров по договору меняет только супер-админ (роль проверяется и на бэкенде);
  // у товарных направлений разряд в заказ-наряде не используется.
  const canManageGrades =
    user?.role === 'SUPER_ADMIN' && !isProductDirectionPackageKind(packageKind);
  const canShare = isPackageWorkOrderShareableHubTab(panelTab);
  const shareTitle =
    panelTab === 'finalWorkOrder' && hubCtx.activeFinalWorkOrderDocId !== 'common'
      ? 'Отправить заказ-наряд выбранного мастера'
      : 'Отправить заказ-наряд';

  return (
    <div className={hubStyles.modalBody} data-repair-work-orders-hub-modal>
      <div className={hubStyles.hubToolbar}>
        <div
          className={`${cdChrome.tabBar} ${cdChrome.blockTabs} ${cdChrome.packageTabBarCompact} ${cdBase.blockTabs} ${cdBase.packageTabBarCompact} ${hubStyles.hubTabBar}`}
          role="tablist"
        >
          {hubTabs.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={panelTab === id}
              title={packageWorkOrderHubTabLabel(id, false, packageKind)}
              className={`${cdChrome.tab} ${panelTab === id ? `${cdChrome.tabActive} ${hubStyles.hubTabActive}` : ''} ${
                id === 'interactiveFinalEstimate' || id === 'finalWorkOrder'
                  ? cdChrome.summaryTab
                  : ''
              } ${id === 'interactiveFinalEstimate' ? cdChrome.summaryTabFirst : ''} ${
                id === 'finalWorkOrder' ? cdChrome.summaryTabLast : ''
              }`}
              onClick={() => onPanelTabChange(id)}
            >
              <span className={cdProduct.packageTabLabelInner}>
                <span>{packageWorkOrderHubTabLabel(id, true, packageKind)}</span>
                {id === 'interactiveFinalEstimate' ? (
                  <span
                    className={`${cdInteractiveEstimate.packageTabUnassignedBadge} ${
                      unassignedInteractiveRowsCount === 0
                        ? cdInteractiveEstimate.packageTabUnassignedBadgeDone
                        : cdInteractiveEstimate.packageTabUnassignedBadgePending
                    }`}
                    title="Количество неприкреплённых позиций"
                  >
                    {unassignedInteractiveRowsCount}
                  </span>
                ) : null}
              </span>
            </button>
          ))}
        </div>
        <div className={hubStyles.hubToolbarActions}>
          {canManageGrades ? (
            <button
              type="button"
              className={hubStyles.headerTextBtn}
              title="Разряды мастеров по этому договору (только супер-админ)"
              onClick={() => setGradesOpen(true)}
            >
              Разряды мастеров
            </button>
          ) : null}
          {canShare ? (
            <button
              type="button"
              className={hubStyles.headerIconBtn}
              title={shareTitle}
              aria-label={shareTitle}
              onClick={() => setShareOpen(true)}
            >
              <PaperAirplaneIcon className={hubStyles.headerIcon} aria-hidden />
            </button>
          ) : null}
          <button
            type="button"
            className={hubStyles.headerIconBtn}
            title="Печать"
            aria-label="Печать"
            onClick={() => printPackageWorkOrderHubTab(panelTab, hubCtx)}
          >
            <PrinterIcon className={hubStyles.headerIcon} aria-hidden />
          </button>
        </div>
      </div>
      <div className={hubStyles.panelsScroll}>
        <PackageWorkOrdersHubPanels panelTab={panelTab} />
      </div>
      <PackageWorkOrderShareModal
        isOpen={shareOpen}
        onClose={() => setShareOpen(false)}
        panelTab={panelTab}
        hubCtx={hubCtx}
      />
      <PackageInstallerContractGradesModal
        isOpen={gradesOpen}
        onClose={() => setGradesOpen(false)}
      />
    </div>
  );
}

/**
 * Одна модалка на весь жизненный цикл (как «Настройки обучающей платформы»):
 * без remount при окончании загрузки — плавное появление/исчезновение.
 */
export function PackageWorkOrdersHubModal({
  isOpen,
  onClose,
  panelTab,
  onPanelTabChange,
  addendumSlotCount,
  packageKind = 'REPAIR',
  unassignedInteractiveRowsCount,
  headerContractNumberLabel,
  headerContractDateLabel,
  loading = false,
  error = null,
  workOrderHubContextValue = null,
}: PackageWorkOrdersHubModalProps) {
  const showReady = !loading && !error;
  const readyBody = showReady ? (
    <PackageWorkOrdersHubReadyBody
      panelTab={panelTab}
      onPanelTabChange={onPanelTabChange}
      addendumSlotCount={addendumSlotCount}
      packageKind={packageKind}
      unassignedInteractiveRowsCount={unassignedInteractiveRowsCount}
    />
  ) : null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <PackageWorkOrdersHubModalTitle
          headerContractNumberLabel={headerContractNumberLabel}
          headerContractDateLabel={headerContractDateLabel}
          onClose={onClose}
        />
      }
      titleClassName={hubStyles.modalTitle}
      size="lg"
      showCloseButton={false}
      compactOnMobile
      alignTop
      className={hubStyles.modalPanel}
      contentClassName={hubStyles.modalContent}
    >
      {loading ? (
        <p data-modal-form-hint style={{ margin: 0 }}>
          Загрузка…
        </p>
      ) : null}
      {error ? (
        <p data-modal-form-error style={{ margin: 0 }}>
          {error}
        </p>
      ) : null}
      {workOrderHubContextValue != null ? (
        <PackageWorkOrderHubProvider value={workOrderHubContextValue}>
          {readyBody}
        </PackageWorkOrderHubProvider>
      ) : (
        readyBody
      )}
    </Modal>
  );
}
