import { Suspense } from 'react';

import { notFound } from 'next/navigation';

import { fetchSitePublicModules } from '@/shared/api/site-public';
import { isModuleDisabled } from '@/shared/lib/instance-modules';
import { PageSuspenseFallback } from '@/shared/ui/PageSuspenseFallback';
import { BlogPage } from '@/views/blog/ui/BlogPage';

export default async function BlogListPage() {
  // Раздел выключен в «Настройки → Модули экземпляра» — страница не существует
  if (isModuleDisabled(await fetchSitePublicModules(), 'blog')) notFound();
  return (
    <Suspense fallback={<PageSuspenseFallback />}>
      <BlogPage />
    </Suspense>
  );
}

export async function generateMetadata() {
  if (isModuleDisabled(await fetchSitePublicModules(), 'blog')) {
    return { title: 'Страница не найдена' };
  }
  return {
    title: 'Полезные статьи',
    description: 'Полезные статьи и советы: ремонт, двери, мебель и интерьер.',
  };
}
