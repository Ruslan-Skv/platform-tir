'use client';

import { useCallback, useMemo } from 'react';

import type { PhotoFrameSource } from '@/features/photo-editor/components/FramedPreview';
import { PhotoEditor } from '@/features/photo-editor/components/PhotoEditor';
import { createPskPresetConfig } from '@/features/photo-template/lib/photo-template-psk-preset';
import type { AdminPhotoTemplate } from '@/shared/api/admin-photo';

/** Рамка, которая работает, пока в библиотеке нет ни одного шаблона, — как в форме объекта. */
const PSK_FALLBACK_NAME = 'Фирменный макет ПСК';

export interface PhotoEditorTabProps {
  /** Шаблоны библиотеки: включённые показываются рамками в редакторе */
  templates: readonly AdminPhotoTemplate[];
  /** Число снимков в редакторе: пока оно есть, уход со вкладки или со страницы спрашивает подтверждение */
  onPhotoCountChange: (count: number) => void;
}

/** Вкладка «Обработка фото»: редактор снимков на всю высоту под шапкой раздела и вкладками. */
export function PhotoEditorTab({ templates, onPhotoCountChange }: PhotoEditorTabProps) {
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
    (_edited: number, total: number) => onPhotoCountChange(total),
    [onPhotoCountChange]
  );

  return <PhotoEditor frames={frames} onDirtyChange={handleDirtyChange} />;
}
