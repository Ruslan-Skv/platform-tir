'use client';

import { PhotoTemplatePageView } from './editor/PhotoTemplatePageView';
import { usePhotoTemplatePage } from './hooks/usePhotoTemplatePage';

export function PhotoTemplatePage() {
  const model = usePhotoTemplatePage();
  return <PhotoTemplatePageView model={model} />;
}
