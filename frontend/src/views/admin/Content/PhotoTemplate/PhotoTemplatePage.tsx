'use client';

import { PhotoTemplateLibraryView } from './list/PhotoTemplateLibraryView';
import { usePhotoTemplateLibrary } from './list/hooks/usePhotoTemplateLibrary';

export function PhotoTemplatePage() {
  const model = usePhotoTemplateLibrary();
  return <PhotoTemplateLibraryView model={model} />;
}
