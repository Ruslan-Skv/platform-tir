'use client';

import { useEffect, useState } from 'react';

import {
  type ContractDocumentPackageInstallerAdvance,
  type ContractDocumentPackageInstallerAdvancePatch,
  type ContractDocumentPackageInstallerAdvancePaymentMethod,
} from '@/shared/api/admin-contract-document-packages';
import { INSTALLER_ADVANCE_PAYMENT_METHOD_LABELS } from '@/shared/constants/installerAdvancePaymentMethod';
import { Modal } from '@/shared/ui/Modal';

import cdHubModals from '../../../../styles/hub-modals.module.css';

export type PackageInstallerAdvanceEditModalOption = {
  installerId: string;
  label: string;
};

export type PackageInstallerAdvancesEditModalProps = {
  advance: ContractDocumentPackageInstallerAdvance | null;
  /** Мастера, доступные для переноса записи (привязанные к договору + из журнала). */
  installerOptions: PackageInstallerAdvanceEditModalOption[];
  /** Пока PATCH летит на сервер — блокируем форму и кнопку «Сохранить». */
  saving: boolean;
  onClose: () => void;
  onSave: (patch: ContractDocumentPackageInstallerAdvancePatch) => void;
};

type EditDraft = {
  installerId: string;
  paidAt: string;
  amount: string;
  /** Способ оплаты; '' — не указан (записи до появления поля). */
  paymentMethod: ContractDocumentPackageInstallerAdvancePaymentMethod | '';
  note: string;
};

function draftFromAdvance(advance: ContractDocumentPackageInstallerAdvance): EditDraft {
  const amountNum = Number.parseFloat(advance.amount);
  return {
    installerId: advance.installerId ?? '',
    paidAt: advance.paidAt,
    amount: Number.isFinite(amountNum) ? String(amountNum) : '',
    paymentMethod: advance.paymentMethod ?? '',
    note: advance.note ?? '',
  };
}

export function PackageInstallerAdvancesEditModal({
  advance,
  installerOptions,
  saving,
  onClose,
  onSave,
}: PackageInstallerAdvancesEditModalProps) {
  const [draft, setDraft] = useState<EditDraft>(() =>
    advance
      ? draftFromAdvance(advance)
      : { installerId: '', paidAt: '', amount: '', paymentMethod: '', note: '' }
  );

  // При открытии модалки на другой строке журнала — перечитываем черновик.
  useEffect(() => {
    if (advance) setDraft(draftFromAdvance(advance));
  }, [advance]);

  if (!advance) {
    return (
      <Modal isOpen={false} onClose={onClose} title="Изменить аванс" showCloseButton>
        <div />
      </Modal>
    );
  }

  // Запятая допустима как десятичный разделитель при вводе суммы.
  const parsedAmount = Number.parseFloat(draft.amount.trim().replace(',', '.'));
  const amountRounded = Math.round(parsedAmount * 100) / 100;
  // Сумма — со знаком: аванс > 0, удержание < 0; ноль не допускается.
  const amountValid = Number.isFinite(parsedAmount) && amountRounded !== 0;
  const formComplete = draft.installerId !== '' && draft.paidAt.trim() !== '' && amountValid;

  const handleSave = () => {
    if (!formComplete || saving) return;
    onSave({
      installerId: draft.installerId,
      paidAt: draft.paidAt,
      amount: amountRounded,
      paymentMethod: draft.paymentMethod === '' ? null : draft.paymentMethod,
      note: draft.note.trim() ? draft.note.trim() : null,
    });
  };

  const currentInstallerMissing =
    draft.installerId !== '' &&
    !installerOptions.some((opt) => opt.installerId === draft.installerId);

  return (
    <Modal
      isOpen
      onClose={() => {
        if (!saving) onClose();
      }}
      title="Изменить аванс"
      size="md"
      showCloseButton
      compactOnMobile
    >
      <div className={cdHubModals.neutralFormShell} data-modal-form data-modal-density="compact">
        <p data-modal-form-hint style={{ marginTop: 0 }}>
          Менять и удалять записи авансов может только супер-админ — для исправления ошибок. Итоги
          по мастерам пересчитаются автоматически.
        </p>
        <div data-modal-form-grid>
          <div data-modal-form-group>
            <label htmlFor="advance_edit_installer">Мастер</label>
            <select
              id="advance_edit_installer"
              value={draft.installerId}
              disabled={saving}
              onChange={(e) => setDraft((d) => ({ ...d, installerId: e.target.value }))}
            >
              <option value="">Выберите мастера…</option>
              {currentInstallerMissing ? (
                <option value={draft.installerId}>
                  {advance.installerName ?? 'Мастер удалён из справочника'}
                </option>
              ) : null}
              {installerOptions.map((opt) => (
                <option key={opt.installerId} value={opt.installerId}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div data-modal-form-group>
            <label htmlFor="advance_edit_date">Дата выдачи</label>
            <input
              id="advance_edit_date"
              type="date"
              value={draft.paidAt}
              disabled={saving}
              onChange={(e) => setDraft((d) => ({ ...d, paidAt: e.target.value }))}
            />
          </div>
          <div data-modal-form-group>
            <label htmlFor="advance_edit_amount">Сумма, ₽</label>
            {/* Без inputMode="decimal": цифровая клавиатура не даёт ввести минус удержания. */}
            <input
              id="advance_edit_amount"
              value={draft.amount}
              disabled={saving}
              placeholder="Напр. 15000 или 15000,50"
              title="Для удержания укажите сумму со знаком минус"
              autoComplete="off"
              onChange={(e) => setDraft((d) => ({ ...d, amount: e.target.value }))}
            />
            {draft.amount.trim() !== '' && !amountValid ? (
              <p data-modal-form-error role="alert">
                Укажите число, не равное нулю (удержание — со знаком минус)
              </p>
            ) : null}
          </div>
          <div data-modal-form-group>
            <label htmlFor="advance_edit_payment_method">Способ оплаты</label>
            <select
              id="advance_edit_payment_method"
              value={draft.paymentMethod}
              disabled={saving}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  paymentMethod: e.target.value as
                    | ContractDocumentPackageInstallerAdvancePaymentMethod
                    | '',
                }))
              }
            >
              <option value="">Не указан</option>
              {Object.entries(INSTALLER_ADVANCE_PAYMENT_METHOD_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div data-modal-form-group>
          <label htmlFor="advance_edit_note">Комментарий</label>
          <input
            id="advance_edit_note"
            type="text"
            value={draft.note}
            disabled={saving}
            placeholder="Напр. Аванс за электрику"
            onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))}
          />
        </div>
        <div data-modal-form-actions>
          <button type="button" data-modal-btn="secondary" disabled={saving} onClick={onClose}>
            Отмена
          </button>
          <button
            data-admin-mutation
            type="button"
            data-modal-btn="primary"
            disabled={saving || !formComplete}
            onClick={handleSave}
          >
            {saving ? 'Сохранение…' : 'Сохранить изменения'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
