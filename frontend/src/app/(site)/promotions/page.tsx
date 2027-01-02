import { notFound } from 'next/navigation';

import { fetchSitePublicModules } from '@/shared/api/site-public';
import { isModuleDisabled } from '@/shared/lib/instance-modules';
import { fetchSiteTexts } from '@/shared/lib/seo';
import { PromotionsPage } from '@/views/promotions/ui/PromotionsPage/PromotionsPage';

export default async function PromotionsListPage() {
  // Раздел выключен в «Настройки → Модули экземпляра» — страница не существует
  if (isModuleDisabled(await fetchSitePublicModules(), 'promotions')) notFound();
  return <PromotionsPage />;
}

export async function generateMetadata() {
  if (isModuleDisabled(await fetchSitePublicModules(), 'promotions')) {
    return { title: 'Страница не найдена' };
  }
  // Город — из профиля компании («Компания и бренд»)
  const { inCity } = await fetchSiteTexts();
  return {
    title: 'Акции',
    description: `Специальные предложения и выгодные условия на двери, окна, мебель и ремонт${inCity}.`,
  };
}
