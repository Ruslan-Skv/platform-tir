'use client';

import { useCallback, useEffect, useState } from 'react';

import { ConfirmModal } from '@/shared/ui/ConfirmModal';
import { Modal } from '@/shared/ui/Modal';

import type { PhotoInput } from '../engine/load-photo';
import type { PhotoFrameSource } from './FramedPreview';
import { PhotoEditor } from './PhotoEditor';
import styles from './PhotoEditorDialog.module.css';

export interface PhotoEditorDialogProps {
  isOpen: boolean;
  onClose: () => void;
  /** Снимок, который открывается в редакторе: файл или адрес на сервере */
  input: PhotoInput | null;
  /** Шаблоны рамок — для показа «В рамке» и формата кадра */
  frames?: readonly PhotoFrameSource[];
  /** Применить обработку: render собирает кадр в полном разрешении */
  onApply: (render: () => HTMLCanvasElement, geometryChanged: boolean) => void | Promise<void>;
}

const NO_INPUTS: readonly PhotoInput[] = [];
const NO_FRAMES: readonly PhotoFrameSource[] = [];

/**
 * Редактор одного снимка в почти полноэкранном окне — открывается из формы объекта «Наши работы».
 * Закрытие с правками спрашивает подтверждение: они не будут применены.
 */
export function PhotoEditorDialog({
  isOpen,
  onClose,
  input,
  frames,
  onApply,
}: PhotoEditorDialogProps) {
  const [edited, setEdited] = useState(0);
  const [busy, setBusy] = useState(false);
  const [cancelAsk, setCancelAsk] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setEdited(0);
      setCancelAsk(false);
    }
  }, [isOpen]);

  const handleDirtyChange = useCallback((count: number) => setEdited(count), []);
  const handleBusyChange = useCallback((value: boolean) => setBusy(value), []);

  /** Esc, клик мимо окна и кнопка «Отмена»: с правками — только после подтверждения. */
  const requestClose = useCallback(() => {
    if (busy) return;
    if (edited > 0) setCancelAsk(true);
    else onClose();
  }, [busy, edited, onClose]);

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={requestClose}
        size="xl"
        showCloseButton={false}
        ariaLabel="Обработка фото"
        className={styles.panel}
        contentClassName={styles.content}
      >
        <PhotoEditor
          single
          frames={frames ?? NO_FRAMES}
          initialInputs={input ? [input] : NO_INPUTS}
          onDirtyChange={handleDirtyChange}
          onApply={onApply}
          onClose={requestClose}
          onBusyChange={handleBusyChange}
        />
      </Modal>
      <ConfirmModal
        isOpen={cancelAsk}
        onClose={() => setCancelAsk(false)}
        onConfirm={onClose}
        title="Закрыть без применения?"
        message="Правки этого фото не сохранятся — в объекте останется прежний снимок."
        confirmText="Закрыть без применения"
        cancelText="Вернуться к редактору"
        variant="danger"
      />
    </>
  );
}
