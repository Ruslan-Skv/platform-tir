'use client';

import { useState } from 'react';

import { ConfirmModal } from '@/shared/ui/ConfirmModal';
import cdBase from '@/views/admin/ContractDocuments/styles/base.module.css';
import cdHub from '@/views/admin/ContractDocuments/styles/contracts-list-hub.module.css';
import cdWorkspace from '@/views/admin/ContractDocuments/styles/estimates-workspace.module.css';

import styles from './PhotoTemplatePage.module.css';
import { PhotoTemplatePageHeader } from './PhotoTemplatePageHeader';
import { type PhotoTemplateTab, PhotoTemplateTabs } from './PhotoTemplateTabs';
import { useLeaveGuard } from './editor/hooks/useLeaveGuard';
import {
  PhotoTemplateLibraryActions,
  PhotoTemplateLibraryView,
} from './list/PhotoTemplateLibraryView';
import { usePhotoTemplateLibrary } from './list/hooks/usePhotoTemplateLibrary';
import { PhotoEditorTab } from './photo-editor/PhotoEditorTab';

/** Раздел «Фотошоп»: шапка, под ней вкладки «Шаблоны» и «Обработка фото». */
export function PhotoTemplatePage() {
  const model = usePhotoTemplateLibrary();
  const [tab, setTab] = useState<PhotoTemplateTab>('templates');
  // в редакторе обработки есть фото: уход со вкладки или со страницы спрашивает подтверждение
  const [photoCount, setPhotoCount] = useState(0);
  const guard = useLeaveGuard({ enabled: true, isDirty: photoCount > 0, saving: false });

  const changeTab = (next: PhotoTemplateTab) => {
    if (next === tab) return;
    guard.requestLeave(() => {
      // снимки уходят вместе с редактором
      setPhotoCount(0);
      setTab(next);
    });
  };

  return (
    <div
      className={[
        cdBase.page,
        cdWorkspace.pageWide,
        cdHub.contractsListPage,
        styles.page,
        tab === 'editor' ? styles.pageEditor : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <PhotoTemplatePageHeader
        templatesCount={model.templates.length}
        refreshing={model.refreshing}
        onRefresh={() => void model.reload()}
        actions={tab === 'templates' ? <PhotoTemplateLibraryActions model={model} /> : null}
      >
        <PhotoTemplateTabs value={tab} onChange={changeTab} />
      </PhotoTemplatePageHeader>

      {tab === 'editor' ? (
        <div className={styles.editorTab}>
          <PhotoEditorTab templates={model.templates} onPhotoCountChange={setPhotoCount} />
        </div>
      ) : (
        <PhotoTemplateLibraryView model={model} />
      )}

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
