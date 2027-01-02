'use client';

import { useCallback, useMemo } from 'react';

import type { PhotoFrameSource } from '@/features/photo-editor/components/FramedPreview';
import { PhotoEditor } from '@/features/photo-editor/components/PhotoEditor';
import { getFallbackFrame } from '@/features/photo-template/document/builtin-templates';
import type { AdminPhotoTemplate } from '@/shared/api/admin-photo';
import { useCompanyProfile } from '@/shared/lib/contexts/SitePublicConfigContext';

export interface PhotoEditorTabProps {
  /** Шаблоны библиотеки: включённые показываются рамками в редакторе */
  templates: readonly AdminPhotoTemplate[];
  /** Число снимков в редакторе: пока оно есть, уход со вкладки или со страницы спрашивает подтверждение */
  onPhotoCountChange: (count: number) => void;
}

/** Вкладка «Обработка фото»: редактор снимков на всю высоту под шапкой раздела и вкладками. */
export function PhotoEditorTab({ templates, onPhotoCountChange }: PhotoEditorTabProps) {
  const { brandPreset } = useCompanyProfile();
  const frames = useMemo<readonly PhotoFrameSource[]>(() => {
    const enabled = templates.filter((template) => template.isEnabled);
    // Рамка, которая работает, пока в библиотеке нет ни одного шаблона, — как в форме объекта
    if (enabled.length === 0) {
      const fallback = getFallbackFrame(brandPreset);
      return [
        {
          id: null,
          name: fallback.name,
          document: fallback.document,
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
  }, [templates, brandPreset]);

  const handleDirtyChange = useCallback(
    (_edited: number, total: number) => onPhotoCountChange(total),
    [onPhotoCountChange]
  );

  return <PhotoEditor frames={frames} onDirtyChange={handleDirtyChange} />;
}
