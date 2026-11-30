'use client';

import { useRef } from 'react';

import type { ContractDocumentPackageKind } from '@/shared/api/admin-contract-document-packages';
import { ConfirmModal } from '@/shared/ui/ConfirmModal';
import { Modal } from '@/shared/ui/Modal';
import crmFormStyles from '@/views/admin/CRM/Customers/modals/AddCrmCustomerModal.module.css';
import modalStyles from '@/views/admin/Catalog/Components/shared/ComponentCatalogModal.module.css';

import cdHubModals from '../../../../styles/hub-modals.module.css';
import { packageKindUiLabel, packageKindsWithCreateEnabled } from '../../../config';
import { PackageHubModal } from '../../../platform/hub/hubModal/PackageHubModal';
import { PackageInvoicesHubListModal } from '../../../platform/hub/invoices/PackageInvoicesHubListModal';
import { PackageQuestionnairesHubListModal } from '../../../platform/hub/questionnaires/PackageQuestionnairesHubListModal';
import type { PackageQuestionnaireHubTabId } from '../../../platform/hub/questionnaires/packageQuestionnaireHubTabs';
import { PackageWorkOrdersHubListModal } from '../../../platform/hub/workOrders/PackageWorkOrdersHubListModal';
import { PackageCustomerDocumentsShareModal } from '../../../platform/share/PackageCustomerDocumentsShareModal';
import { PackageRemoteSigningModal } from '../../../platform/share/PackageRemoteSigningModal';
import createDirectionStyles from './ContractsCreateDirectionModal.module.css';
import type { ContractsListActPhotoItem } from './contractsListActPhotos';
import { PackageContractTrashModal } from './modals/PackageContractTrashModal';
import { useListModalPresence } from './useListModalPresence';

type ContractsListModalsProps = {
  creating: boolean;
  createDirectionModalOpen: boolean;
  createDirectionBusyKind: ContractDocumentPackageKind | null;
  onCloseCreateDirection: () => void;
  onCreate: (kind: ContractDocumentPackageKind) => void;
  actPhotosModal: { items: ContractsListActPhotoItem[]; contractLabel: string } | null;
  onCloseActPhotos: () => void;
  deleteConfirmOpen: boolean;
  deleteConfirmMessage: string;
  onCloseDeleteConfirm: () => void;
  onConfirmDelete: () => void;
  revertSignConfirmOpen: boolean;
  revertSignConfirmMessage: string;
  onCloseRevertSignConfirm: () => void;
  onConfirmRevertSign: () => void;
  trashOpen: boolean;
  onCloseTrash: () => void;
  onTrashRestored: () => void;
  packageHubPackageId: string | null;
  onClosePackageHub: () => void;
  onPackageHubUpdated: () => void;
  invoicesHubPackageId: string | null;
  onCloseInvoicesHub: () => void;
  onInvoicesHubUpdated: () => void;
  workOrdersHubPackageId: string | null;
  onCloseWorkOrdersHub: () => void;
  onWorkOrdersHubUpdated: () => void;
  questionnairesHubPackageId: string | null;
  onCloseQuestionnairesHub: () => void;
  onQuestionnairesHubUpdated: () => void;
  /**
   * Открыть «Анкеты договора» пакета на вкладке — напоминания об анкетах
   * в таймлайне хаба (хаб при этом закрывается).
   */
  onOpenQuestionnairesHub: (packageId: string, tab: PackageQuestionnaireHubTabId) => void;
  /** Вкладка «Анкет» для следующего открытия из списка. */
  questionnairesHubPreferredTab: PackageQuestionnaireHubTabId;
  /** Вернуться в хаб «Оплаты и Управление договором» (анкеты открыты из его таймлайна). */
  onReturnToPackageHub: (packageId: string) => void;
  customerSharePackageId: string | null;
  onCloseCustomerShare: () => void;
  remoteSigningPackageId: string | null;
  onCloseRemoteSigning: () => void;
  onRemoteSigningCreated?: () => void;
};

export function ContractsListModals({
  creating,
  createDirectionModalOpen,
  createDirectionBusyKind,
  onCloseCreateDirection,
  onCreate,
  actPhotosModal,
  onCloseActPhotos,
  deleteConfirmOpen,
  deleteConfirmMessage,
  onCloseDeleteConfirm,
  onConfirmDelete,
  revertSignConfirmOpen,
  revertSignConfirmMessage,
  onCloseRevertSignConfirm,
  onConfirmRevertSign,
  trashOpen,
  onCloseTrash,
  onTrashRestored,
  packageHubPackageId,
  onClosePackageHub,
  onPackageHubUpdated,
  invoicesHubPackageId,
  onCloseInvoicesHub,
  onInvoicesHubUpdated,
  workOrdersHubPackageId,
  onCloseWorkOrdersHub,
  onWorkOrdersHubUpdated,
  questionnairesHubPackageId,
  onCloseQuestionnairesHub,
  onQuestionnairesHubUpdated,
  onOpenQuestionnairesHub,
  questionnairesHubPreferredTab,
  onReturnToPackageHub,
  customerSharePackageId,
  onCloseCustomerShare,
  remoteSigningPackageId,
  onCloseRemoteSigning,
  onRemoteSigningCreated,
}: ContractsListModalsProps) {
  const packageHub = useListModalPresence(packageHubPackageId);
  const invoicesHub = useListModalPresence(invoicesHubPackageId);
  const workOrdersHub = useListModalPresence(workOrdersHubPackageId);
  const questionnairesHub = useListModalPresence(questionnairesHubPackageId);
  /**
   * Пакет, из хаба которого открыты анкеты: при закрытии анкет вернуться
   * в хаб «Оплаты и Управление договором».
   */
  const questionnairesFromPackageHubRef = useRef<string | null>(null);

  const handleCloseQuestionnairesHub = () => {
    const returnToPackageHubId = questionnairesFromPackageHubRef.current;
    questionnairesFromPackageHubRef.current = null;
    onCloseQuestionnairesHub();
    if (returnToPackageHubId) onReturnToPackageHub(returnToPackageHubId);
  };

  return (
    <>
      <Modal
        isOpen={createDirectionModalOpen}
        onClose={() => {
          if (creating) return;
          onCloseCreateDirection();
        }}
        title="Новое оформление договора"
        size="sm"
        className={crmFormStyles.modalPanel}
        showCloseButton={!creating}
        compactOnMobile
      >
        <div
          className={`${crmFormStyles.formShell} ${modalStyles.formBlueShell}`}
          data-modal-form
          data-modal-density="compact"
        >
          <p data-modal-form-hint style={{ marginTop: 0 }}>
            Выберите направление, по которому создаётся пакет документов.
          </p>
          <div
            className={createDirectionStyles.directionList}
            role="group"
            aria-label="Направление"
          >
            {packageKindsWithCreateEnabled().map((kind, index) => (
              <button
                key={kind}
                type="button"
                data-modal-btn={index === 0 ? 'primary' : 'secondary'}
                disabled={creating}
                aria-busy={createDirectionBusyKind === kind}
                onClick={() => void onCreate(kind)}
              >
                {createDirectionBusyKind === kind ? 'Создание…' : packageKindUiLabel(kind)}
              </button>
            ))}
          </div>
          <div data-modal-form-actions>
            <button
              type="button"
              data-modal-btn="secondary"
              disabled={creating}
              onClick={onCloseCreateDirection}
            >
              Отмена
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={actPhotosModal != null}
        onClose={onCloseActPhotos}
        title={
          actPhotosModal
            ? `Фото актов (${actPhotosModal.contractLabel})`
            : 'Фото актов к статусам договора'
        }
        size="lg"
        compactOnMobile
      >
        {actPhotosModal ? (
          <div data-modal-form data-modal-density="compact">
            <p data-modal-form-hint style={{ marginTop: 0 }}>
              Снимки, загруженные при установке этапов «В работе» и «Договор закрыт».
            </p>
            <div className={cdHubModals.packageAttachedActPhotosList}>
              {actPhotosModal.items.map((it) => (
                <section key={it.key} className={cdHubModals.packageAttachedActPhotoBlock}>
                  <h3 className={cdHubModals.packageAttachedActPhotoTitle}>{it.title}</h3>
                  <p className={cdHubModals.packageAttachedActPhotoMeta}>
                    Дата по акту: <strong>{it.dateLabel}</strong>
                  </p>
                  <div className={cdHubModals.packageWorkStartModalPreview}>
                    <a
                      href={it.src}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cdHubModals.packageAttachedActPhotoImageLink}
                    >
                      {it.src.toLowerCase().endsWith('.pdf') ? (
                        // Акт, подписанный по ЭП: вместо фото — PDF с отметкой о подписании.
                        <span>Акт подписан электронно — открыть PDF с отметкой ЭП</span>
                      ) : (
                        <img src={it.src} alt={it.title} />
                      )}
                    </a>
                  </div>
                  <p className={cdHubModals.packageAttachedActPhotoLinkLine}>
                    <a href={it.src} target="_blank" rel="noopener noreferrer">
                      Открыть в полном размере
                    </a>
                  </p>
                </section>
              ))}
            </div>
            <div data-modal-form-actions>
              <button type="button" data-modal-btn="secondary" onClick={onCloseActPhotos}>
                Закрыть
              </button>
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmModal
        isOpen={deleteConfirmOpen}
        onClose={onCloseDeleteConfirm}
        onConfirm={onConfirmDelete}
        title="Переместить в корзину?"
        message={deleteConfirmMessage}
        confirmText="В корзину"
        cancelText="Отмена"
        variant="danger"
      />

      <ConfirmModal
        isOpen={revertSignConfirmOpen}
        onClose={onCloseRevertSignConfirm}
        onConfirm={onConfirmRevertSign}
        title="Отменить подписание договора?"
        message={revertSignConfirmMessage}
        confirmText="Отменить подписание"
        cancelText="Оставить подписанным"
      />

      <PackageContractTrashModal
        isOpen={trashOpen}
        onClose={onCloseTrash}
        onRestored={onTrashRestored}
      />

      {packageHub.mountedId ? (
        <PackageHubModal
          packageId={packageHub.mountedId}
          isOpen={packageHub.open}
          onClose={onClosePackageHub}
          onUpdated={onPackageHubUpdated}
          onOpenQuestionnairesHub={(tab) => {
            // Хаб закрывается, «Анкеты договора» открываются на нужной вкладке;
            // при закрытии анкет вернёмся в этот же хаб.
            const id = packageHub.mountedId;
            onClosePackageHub();
            if (id) {
              questionnairesFromPackageHubRef.current = id;
              onOpenQuestionnairesHub(id, tab);
            }
          }}
        />
      ) : null}

      {workOrdersHub.mountedId ? (
        <PackageWorkOrdersHubListModal
          packageId={workOrdersHub.mountedId}
          isOpen={workOrdersHub.open}
          onClose={onCloseWorkOrdersHub}
          onUpdated={onWorkOrdersHubUpdated}
        />
      ) : null}

      {invoicesHub.mountedId ? (
        <PackageInvoicesHubListModal
          packageId={invoicesHub.mountedId}
          isOpen={invoicesHub.open}
          onClose={onCloseInvoicesHub}
          onUpdated={onInvoicesHubUpdated}
        />
      ) : null}

      {questionnairesHub.mountedId ? (
        <PackageQuestionnairesHubListModal
          packageId={questionnairesHub.mountedId}
          isOpen={questionnairesHub.open}
          onClose={handleCloseQuestionnairesHub}
          onUpdated={onQuestionnairesHubUpdated}
          preferredTab={questionnairesHubPreferredTab}
        />
      ) : null}

      <PackageCustomerDocumentsShareModal
        isOpen={customerSharePackageId != null}
        onClose={onCloseCustomerShare}
        packageId={customerSharePackageId}
      />
      <PackageRemoteSigningModal
        isOpen={remoteSigningPackageId != null}
        onClose={onCloseRemoteSigning}
        packageId={remoteSigningPackageId}
        onCreated={onRemoteSigningCreated}
      />
    </>
  );
}
