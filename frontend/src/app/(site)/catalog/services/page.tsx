import { notFound } from 'next/navigation';

import { fetchServiceCatalog } from '@/shared/api/service-catalog';
import { fetchSitePublicModules } from '@/shared/api/site-public';
import { isModuleDisabled } from '@/shared/lib/instance-modules';
import { getServerApiBaseUrl } from '@/shared/lib/server-api-base-url';
import { ServiceCatalogPage } from '@/views/services/ui/ServiceCatalogPage';

export const revalidate = 60;

export default async function ServicesListPage() {
  // Раздел выключен в «Настройки → Модули экземпляра» — страница не существует
  if (isModuleDisabled(await fetchSitePublicModules(), 'repair')) notFound();
  const initialData = await fetchServiceCatalog(getServerApiBaseUrl());
  return <ServiceCatalogPage initialData={initialData} />;
}

export async function generateMetadata() {
  if (isModuleDisabled(await fetchSitePublicModules(), 'repair')) {
    return { title: 'Страница не найдена' };
  }
  const data = await fetchServiceCatalog(getServerApiBaseUrl());
  const block = data?.block;
  return {
    title: block?.seoTitle || block?.title || 'Ремонт квартир',
    description:
      block?.seoDescription ||
      'Каталог видов работ с ценами: малярные работы, сантехника, полы, кафель, электромонтаж и другие услуги по ремонту.',
  };
}
