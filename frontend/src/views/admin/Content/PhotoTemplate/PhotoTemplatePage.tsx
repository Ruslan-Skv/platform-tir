'use client';

import { useState } from 'react';

import { type PhotoTemplateTab, PhotoTemplateTabs } from './PhotoTemplateTabs';
import { PhotoTemplateLibraryView } from './list/PhotoTemplateLibraryView';
import { usePhotoTemplateLibrary } from './list/hooks/usePhotoTemplateLibrary';
import { PhotoEditorTab } from './photo-editor/PhotoEditorTab';

export function PhotoTemplatePage() {
  const model = usePhotoTemplateLibrary();
  const [tab, setTab] = useState<PhotoTemplateTab>('templates');

  if (tab === 'editor') {
    return <PhotoEditorTab templates={model.templates} onTabChange={setTab} />;
  }

  return (
    <>
      <PhotoTemplateTabs value={tab} onChange={setTab} />
      <PhotoTemplateLibraryView model={model} />
    </>
  );
}
