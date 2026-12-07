'use client';

import { useCallback, useMemo, useState } from 'react';

import type { PhotoFrameSource } from '@/features/photo-editor/components/FramedPreview';
import { PhotoEditor } from '@/features/photo-editor/components/PhotoEditor';
import { createPskPresetConfig } from '@/features/photo-template/lib/photo-template-psk-preset';
import type { AdminPhotoTemplate } from '@/shared/api/admin-photo';
import { ConfirmModal } from '@/shared/ui/ConfirmModal';

import { type PhotoTemplateTab, PhotoTemplateTabs } from '../PhotoTemplateTabs';
import { useLeaveGuard } from '../editor/hooks/useLeaveGuard';
import styles from './PhotoEditorTab.module.css';

/** Рамка, которая работает, пока в библиотеке нет ни одного шаблона, — как в форме объекта. */
const PSK_FALLBACK_NAME = 'Фирменный макет ПСК';

export interface PhotoEditorTabProps {
  /** Шаблоны библиотеки: включённые показываются рамками в редакторе */
  templates: readonly AdminPhotoTemplate[];
  onTabChange: (tab: PhotoTemplateTab) => void;
}

/** Вкладка «Обработка фото»: редактор снимков на всю высоту страницы. */
export function PhotoEditorTab({ templates, onTabChange }: PhotoEditorTabProps) {
  const [photoCount, setPhotoCount] = useState(0);
  // в редакторе есть фото: уход со вкладки или со страницы спрашивает подтверждение
  const guard = useLeaveGuard({ enabled: true, isDirty: photoCount > 0, saving: false });

  const frames = useMemo<readonly PhotoFrameSource[]>(() => {
    const enabled = templates.filter((template) => template.isEnabled);
    if (enabled.length === 0) {
      return [
        {
          id: null,
          name: PSK_FALLBACK_NAME,
          document: createPskPresetConfig(),
          isDefault: true,
        },
      ];
    }
    return enabled.map((template) => ({
      id: template.id,
      name: template.name,
      document: template.document,
      isDefault: template.isDefault,
    }));
  }, [templates]);

  const handleDirtyChange = useCallback(
    (_edited: number, total: number) => setPhotoCount(total),
    []
  );

  return (
    <div className={styles.page}>
      <PhotoTemplateTabs
        value="editor"
        onChange={(tab) => guard.requestLeave(() => onTabChange(tab))}
      />
      <PhotoEditor frames={frames} onDirtyChange={handleDirtyChange} />
      <ConfirmModal
        isOpen={guard.leaveConfirmOpen}
        onClose={guard.cancelLeave}
        onConfirm={guard.confirmLeaveWithoutSave}
        title="Уйти из редактора?"
        message="Фото уберутся из редактора вместе с обработкой. Скачайте их или отправьте в проект перед уходом."
        confirmText="Уйти"
        cancelText="Остаться"
        variant="danger"
      />
    </div>
  );
}
