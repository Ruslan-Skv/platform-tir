'use client';

import { Modal } from '@/shared/ui/Modal';
import crmFormStyles from '@/views/admin/CRM/Customers/modals/AddCrmCustomerModal.module.css';

import cdHubModals from '../../../../styles/hub-modals.module.css';
import { packageActGenitiveTitle, packageActTodayInputValue } from './actReplacement';
import type { PackageHubModalModel } from './usePackageHubModal';

type PackageHubActReplaceModalProps = Pick<PackageHubModalModel, 'hub'> & {
  /** Этапы хаба заблокированы (несохранённые «Данные» редактора) — замену акта блокируем тоже. */
  actionsDisabled?: boolean;
  actionsTitle?: string;
};

/** Замена ошибочно прикреплённого акта: доступна, пока супер-админ держит замену открытой. */
export function PackageHubActReplaceModal({
  hub,
  actionsDisabled,
  actionsTitle,
}: PackageHubActReplaceModalProps) {
  const replacement = hub.actReplacement;
  const act = replacement.replaceAct;
  return (
    <Modal
      isOpen={act !== null}
      onClose={() => {
        if (replacement.replaceBusy) return;
        replacement.closeReplaceModal();
      }}
      title={act ? `Замена ${packageActGenitiveTitle(act, hub.packageKind)}` : 'Замена акта'}
      size="md"
      className={crmFormStyles.modalPanel}
      showCloseButton
      compactOnMobile
    >
      <div className={cdHubModals.neutralFormShell} data-modal-form data-modal-density="compact">
        <p data-modal-form-hint style={{ marginTop: 0 }}>
          Укажите дату по верному акту и приложите его фото — они заменят ошибочные. Замена открыта
          супер-администратором и доступна один раз.
        </p>
        <div data-modal-form-grid className={cdHubModals.packageWorkStartModalTopGrid}>
          <div data-modal-form-group>
            <label htmlFor="hub_repair_act_replace_date">Дата по акту</label>
            <div className={cdHubModals.packageWorkStartModalDateFieldWrap}>
              <input
                id="hub_repair_act_replace_date"
                type="date"
                value={replacement.replaceDate}
                max={packageActTodayInputValue()}
                onChange={(e) => replacement.setReplaceDate(e.target.value)}
                disabled={replacement.replaceBusy}
              />
            </div>
          </div>
          <div data-modal-form-group>
            <label htmlFor="hub_repair_act_replace_photo">Фото акта</label>
            <div className={cdHubModals.packageWorkStartModalFileRow}>
              <input
                ref={replacement.replaceFileInputRef}
                id="hub_repair_act_replace_photo"
                type="file"
                className={cdHubModals.packageWorkStartModalFileInputSrOnly}
                accept="image/jpeg,image/png,image/webp,image/gif"
                disabled={replacement.replaceBusy}
                onChange={(e) => replacement.setReplaceFile(e.target.files?.[0] ?? null)}
              />
              <label
                htmlFor="hub_repair_act_replace_photo"
                data-modal-btn="secondary"
                className={cdHubModals.packageWorkStartModalFilePickBtn}
              >
                {replacement.replaceFile ? 'Заменить файл' : 'Выберите файл'}
              </label>
            </div>
          </div>
        </div>
        {replacement.replaceFilePreview ? (
          <div className={cdHubModals.packageWorkStartModalPreview}>
            <img src={replacement.replaceFilePreview} alt="Предпросмотр" />
          </div>
        ) : null}
        {replacement.replaceError ? (
          <p data-modal-form-error role="alert">
            {replacement.replaceError}
          </p>
        ) : null}
        <div data-modal-form-actions>
          <button
            type="button"
            data-modal-btn="secondary"
            disabled={replacement.replaceBusy}
            onClick={replacement.closeReplaceModal}
          >
            Отмена
          </button>
          <button
            data-admin-mutation
            type="button"
            data-modal-btn="primary"
            disabled={actionsDisabled || replacement.replaceBusy}
            title={actionsTitle}
            onClick={() => void replacement.confirmReplace()}
          >
            {replacement.replaceBusy ? 'Сохранение…' : 'Заменить акт'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
