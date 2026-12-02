import { fetchPhotoGalleryInitialData } from '@/shared/api/photo';
import { getServerApiBaseUrl } from '@/shared/lib/server-api-base-url';
import { PhotoPage } from '@/views/photo/ui/PhotoPage/PhotoPage';

// Страница остаётся динамической, как и до включения ISR: кэшируются только те страницы,
// где ISR объявлен явным `export const revalidate` (иначе эта стала бы ISR из-за
// `revalidate: 30` у запроса галереи и отдавала бы пустую оболочку первым запросам после деплоя).
export const dynamic = 'force-dynamic';

export default async function PhotoListPage() {
  const initialData = await fetchPhotoGalleryInitialData(getServerApiBaseUrl());
  return <PhotoPage initialData={initialData} />;
}

export function generateMetadata() {
  return {
    title: 'Наши работы | Территория интерьерных решений',
    description:
      'Фотогалерея выполненных проектов: ремонт квартир, санузлов, кухни, гардеробные, двери, окна, натяжные потолки, жалюзи.',
  };
}
