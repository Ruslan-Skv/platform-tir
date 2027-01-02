'use client';

import { useEffect, useRef, useState } from 'react';

import { useCompanyProfile } from '@/shared/lib/contexts/SitePublicConfigContext';
import { Modal } from '@/shared/ui/Modal';
import panelStyles from '@/views/admin/CRM/Customers/modals/AddCrmCustomerModal.module.css';
import { buildContactInfoBlockText } from '@/views/admin/ContractDocuments/core/typography/contractTemplateContactInfoBlock';

interface TemplateContactInfoBlockModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInsert: (text: string) => void;
}

export function TemplateContactInfoBlockModal({
  isOpen,
  onClose,
  onInsert,
}: TemplateContactInfoBlockModalProps) {
  // Сайт и почта для готового текста — из профиля компании («Настройки → Компания и бренд»)
  const company = useCompanyProfile();
  const defaultText = buildContactInfoBlockText(company);
  const [text, setText] = useState(defaultText);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setText(defaultText);
    const t = window.setTimeout(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.select();
    }, 0);
    return () => window.clearTimeout(t);
  }, [isOpen, defaultText]);

  const canInsert = text.trim().length > 0;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Блок «Вопросы и жалобы»"
      size="sm"
      className={panelStyles.modalPanel}
      showCloseButton
    >
      <form
        className={panelStyles.formShell}
        data-modal-form
        data-modal-density="compact"
        onSubmit={(e) => {
          e.preventDefault();
          if (!canInsert) return;
          onInsert(text);
        }}
      >
        <div data-modal-form-group data-modal-span>
          <label htmlFor="template-contact-info-block-text">Текст блока</label>
          <textarea
            id="template-contact-info-block-text"
            ref={textareaRef}
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        <p data-modal-form-hint>
          Текст можно поправить перед вставкой: каждая строка станет отдельным абзацем договора.
          Блок вставится в позицию курсора в шаблоне; после вставки текст редактируется как обычно.
        </p>
        <div data-modal-form-actions>
          <button type="button" data-modal-btn="secondary" onClick={onClose}>
            Отмена
          </button>
          <button type="submit" data-modal-btn="primary" disabled={!canInsert}>
            Вставить
          </button>
        </div>
      </form>
    </Modal>
  );
}
