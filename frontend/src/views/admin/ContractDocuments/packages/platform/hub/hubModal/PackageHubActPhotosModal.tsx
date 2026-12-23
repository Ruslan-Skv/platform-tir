'use client';

import { Modal } from '@/shared/ui/Modal';
import crmFormStyles from '@/views/admin/CRM/Customers/modals/AddCrmCustomerModal.module.css';

import cdHubModals from '../../../../styles/hub-modals.module.css';
import {
  type PackageAttachedActPhoto,
  isPackageActSignedByEp,
  packageActReplacementState,
  packageActShortTitle,
} from './actReplacement';
import type { PackageHubModalModel } from './usePackageHubModal';

type PackageHubActPhotosModalProps = Pick<PackageHubModalModel, 'hub'> & {
  /** Этапы хаба заблокированы (несохранённые «Данные» редактора) — замену акта блокируем тоже. */
  actionsDisabled?: boolean;
  actionsTitle?: string;
};

export function PackageHubActPhotosModal({
  hub,
  actionsDisabled,
  actionsTitle,
}: PackageHubActPhotosModalProps) {
  return (
    <Modal
      isOpen={hub.actPhotosModalOpen}
      onClose={() => hub.setActPhotosModalOpen(false)}
      title="Фото актов к статусам договора"
      size="lg"
      className={crmFormStyles.modalPanel}
      showCloseButton
      compactOnMobile
    >
      <div className={cdHubModals.neutralFormShell} data-modal-form data-modal-density="compact">
        <div className={cdHubModals.packageAttachedActPhotosList}>
          {hub.attachedActPhotos.map((it) => (
            <section key={it.kind} className={cdHubModals.packageAttachedActPhotoBlock}>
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
                  {isPackageActSignedByEp(it.src) ? (
                    // Акт, подписанный по ЭП: вместо фото — PDF с отметкой о подписании.
                    <span>Акт подписан электронно — открыть PDF с отметкой ЭП</span>
                  ) : (
                    <img src={it.src} alt={it.title} />
                  )}
                </a>
              </div>
              <PackageActReplacementActions
                act={it}
                hub={hub}
                actionsDisabled={actionsDisabled}
                actionsTitle={actionsTitle}
              />
            </section>
          ))}
        </div>
        <div data-modal-form-actions>
          <button
            type="button"
            data-modal-btn="primary"
            onClick={() => hub.setActPhotosModalOpen(false)}
          >
            Закрыть
          </button>
        </div>
      </div>
    </Modal>
  );
}

/**
 * Замена ошибочно прикреплённого акта. Открыть замену может только супер-админ
 * (по просьбе менеджера); после этого заменить акт можно один раз — кто угодно
 * с доступом к договору. Акт, подписанный по ЭП, заменить нельзя.
 */
function PackageActReplacementActions({
  act,
  hub,
  actionsDisabled,
  actionsTitle,
}: {
  act: PackageAttachedActPhoto;
  hub: PackageHubModalModel['hub'];
  actionsDisabled?: boolean;
  actionsTitle?: string;
}) {
  const { actReplacement, actReplacementGrants, isSuperAdmin, packageKind } = hub;
  const state = packageActReplacementState(act, actReplacementGrants);
  const actTitle = packageActShortTitle(act.kind, packageKind);
  if (state === 'locked') return null;
  return (
    <div className={cdHubModals.packageAttachedActPhotoActions}>
      {state === 'replaceable' ? (
        <>
          <p className={cdHubModals.packageAttachedActPhotoUnlocked}>
            Замена открыта — можно один раз прикрепить верный акт.
          </p>
          <button
            data-admin-mutation
            type="button"
            data-modal-btn="primary"
            disabled={actionsDisabled || actReplacement.busy}
            title={actionsTitle}
            onClick={() => actReplacement.openReplaceModal(act.kind)}
          >
            Заменить {actTitle.toLowerCase()}
          </button>
          {isSuperAdmin ? (
            <button
              type="button"
              data-modal-btn="secondary"
              disabled={actReplacement.busy}
              title="Закрыть ещё не использованную замену (только для супер-админа)"
              onClick={() => actReplacement.requestLock(act.kind)}
            >
              Закрыть замену
            </button>
          ) : null}
        </>
      ) : null}
      {state === 'unlockable' && isSuperAdmin ? (
        <button
          type="button"
          data-modal-btn="secondary"
          disabled={actReplacement.busy}
          title="Разрешить заменить акт — по просьбе менеджера (только для супер-админа)"
          onClick={() => actReplacement.requestUnlock(act.kind)}
        >
          Открыть замену
        </button>
      ) : null}
      {state === 'unlockable' && !isSuperAdmin ? (
        <p className={cdHubModals.packageAttachedActPhotoHint}>
          Если {actTitle.toLowerCase()} прикреплён ошибочно — попросите супер-администратора открыть
          замену.
        </p>
      ) : null}
    </div>
  );
}
