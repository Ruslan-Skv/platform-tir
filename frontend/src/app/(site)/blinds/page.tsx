import { notFound } from 'next/navigation';

import { fetchBlindsSection } from '@/shared/api/blinds';
import { fetchSitePublicModules } from '@/shared/api/site-public';
import { isModuleDisabled } from '@/shared/lib/instance-modules';
import { getServerApiBaseUrl } from '@/shared/lib/server-api-base-url';
import { BlindsPage } from '@/views/blinds/ui/BlindsPage';
import { BlindsFaqJsonLd } from '@/views/blinds/ui/BlindsPage/BlindsFaqJsonLd';

export const revalidate = 60;

export default async function BlindsRoutePage() {
  // Раздел выключен в «Настройки → Модули экземпляра» — страница не существует
  if (isModuleDisabled(await fetchSitePublicModules(), 'blinds')) notFound();
  const initialData = await fetchBlindsSection(getServerApiBaseUrl());

  return (
    <>
      <BlindsFaqJsonLd items={initialData?.settings.faq ?? []} />
      <BlindsPage initialData={initialData} />
    </>
  );
}

export async function generateMetadata() {
  if (isModuleDisabled(await fetchSitePublicModules(), 'blinds')) {
    return { title: 'Страница не найдена' };
  }
  const data = await fetchBlindsSection(getServerApiBaseUrl());
  const settings = data?.settings;
  return {
    title: settings?.seoTitle || settings?.title || 'Жалюзи',
    description:
      settings?.seoDescription ||
      settings?.description ||
      'Жалюзи и рулонные шторы на заказ: рулонные, зебра день-ночь, вертикальные, горизонтальные, плиссе. Виды тканей и механизмов, управление и способы установки. Бесплатный замер с каталогами, изготовление от 2 дней, монтаж за один визит, гарантия до 3 лет.',
  };
}
