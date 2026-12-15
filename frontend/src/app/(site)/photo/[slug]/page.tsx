import { notFound } from 'next/navigation';

import { fetchPhotoGalleryInitialData, isMissingPhotoCategory } from '@/shared/api/photo';
import { getServerApiBaseUrl } from '@/shared/lib/server-api-base-url';
import { PhotoPage } from '@/views/photo/ui/PhotoPage/PhotoPage';

// Динамическая, как и список галереи: см. photo/page.tsx
export const dynamic = 'force-dynamic';

interface PhotoCategoryPageProps {
  params: Promise<{ slug: string }>;
}

export default async function PhotoCategoryPage({ params }: PhotoCategoryPageProps) {
  const { slug } = await params;
  const initialData = await fetchPhotoGalleryInitialData(getServerApiBaseUrl(), {
    categorySlugs: [slug],
  });

  // Категории нет — настоящая 404: раньше страница с пустой галереей отдавала 200.
  // Сбой бэкенда 404 не даёт: категория не считается отсутствующей, пока её список не загрузился.
  if (isMissingPhotoCategory(initialData, slug)) {
    notFound();
  }

  return <PhotoPage initialCategorySlug={slug} initialData={initialData} />;
}
