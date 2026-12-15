import { cache } from 'react';

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { apiFetchLookup } from '@/shared/lib/api-error';
import { getServerApiBaseUrl } from '@/shared/lib/server-api-base-url';
import { ServiceCategoryPage } from '@/views/services/ui/ServiceCategoryPage';

interface ServiceCategoryPageProps {
  params: Promise<{ slug: string }>;
}

/** Поля категории, которые читает generateMetadata. */
interface ServiceCategoryRouteData {
  name: string;
  description?: string | null;
}

/** Один запрос категории на рендер — для страницы и для метаданных. */
const getServiceCategoryForRoute = cache((slug: string) =>
  apiFetchLookup<ServiceCategoryRouteData>(
    `${getServerApiBaseUrl()}/service-catalog/categories/${slug}`,
    { next: { revalidate: 60 } }
  )
);

const FALLBACK_METADATA = {
  title: 'Ремонт квартир | Территория интерьерных решений',
};

export default async function ServiceCategoryPageRoute({ params }: ServiceCategoryPageProps) {
  const { slug } = await params;

  // Категории нет — настоящая 404: раньше страница с заглушкой отдавала 200.
  // Сбой бэкенда 404 не даёт: страница рендеруется как обычно.
  if ((await getServiceCategoryForRoute(slug)).status === 'not-found') {
    notFound();
  }

  return <ServiceCategoryPage slug={slug} />;
}

export async function generateServiceCategoryMetadata({
  params,
}: ServiceCategoryPageProps): Promise<Metadata> {
  const { slug } = await params;
  const lookup = await getServiceCategoryForRoute(slug);
  if (lookup.status === 'found') {
    return {
      title: `${lookup.data.name} | Ремонт квартир | Территория интерьерных решений`,
      description: lookup.data.description || `Виды работ: ${lookup.data.name}`,
    };
  }

  // Явный 404 от бэкенда: страницу заменяет общая 404, title у неё тот же.
  if (lookup.status === 'not-found') return { title: 'Страница не найдена' };

  return FALLBACK_METADATA;
}
