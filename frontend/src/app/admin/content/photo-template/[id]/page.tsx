import { PhotoTemplateEditorPage } from '@/views/admin/Content/PhotoTemplate';

interface PhotoTemplateEditorRouteProps {
  params: Promise<{ id: string }>;
}

export default async function PhotoTemplateEditorRoute({ params }: PhotoTemplateEditorRouteProps) {
  const { id } = await params;
  return <PhotoTemplateEditorPage templateId={id} />;
}
