import { fetchPhotoGalleryInitialData } from '@/shared/api/photo';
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
  return <PhotoPage initialCategorySlug={slug} initialData={initialData} />;
}
