'use client';

import { PhotoTemplateEditorView } from './editor/PhotoTemplateEditorView';
import { usePhotoTemplateEditor } from './editor/hooks/usePhotoTemplateEditor';

interface PhotoTemplateEditorPageProps {
  templateId: string;
}

export function PhotoTemplateEditorPage({ templateId }: PhotoTemplateEditorPageProps) {
  const model = usePhotoTemplateEditor(templateId);
  return <PhotoTemplateEditorView model={model} />;
}
