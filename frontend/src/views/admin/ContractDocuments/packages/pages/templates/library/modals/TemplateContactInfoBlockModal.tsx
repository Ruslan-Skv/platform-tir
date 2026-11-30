'use client';

import { useEffect, useRef, useState } from 'react';

import { Modal } from '@/shared/ui/Modal';
import panelStyles from '@/views/admin/CRM/Customers/modals/AddCrmCustomerModal.module.css';
import { DEFAULT_CONTACT_INFO_BLOCK_TEXT } from '@/views/admin/ContractDocuments/core/typography/contractTemplateContactInfoBlock';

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
  const [text, setText] = useState(DEFAULT_CONTACT_INFO_BLOCK_TEXT);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setText(DEFAULT_CONTACT_INFO_BLOCK_TEXT);
    const t = window.setTimeout(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.select();
    }, 0);
    return () => window.clearTimeout(t);
  }, [isOpen]);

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
