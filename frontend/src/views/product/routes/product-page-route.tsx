import { cache } from 'react';

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { apiFetchLookup } from '@/shared/lib/api-error';
import { fetchSiteTexts } from '@/shared/lib/seo';
import { getServerApiBaseUrl } from '@/shared/lib/server-api-base-url';
import { ProductDetailPage } from '@/views/product/ui/ProductDetailPage';
import type { ProductData } from '@/views/product/ui/ProductDetailPage/product-detail-page.types';

interface ProductPageProps {
  params: Promise<{
    slug: string;
  }>;
}

/** Поля товара, которые маршрут читает для метаданных (SEO-полей в ProductData нет). */
type ProductRouteData = ProductData & {
  seoTitle?: string | null;
  seoDescription?: string | null;
};

/** Один запрос товара на рендер — для страницы и для метаданных. */
const getProductForRoute = cache((slug: string) =>
  apiFetchLookup<ProductRouteData>(`${getServerApiBaseUrl()}/products/slug/${slug}`, {
    cache: 'no-store',
  })
);

export default async function ProductPageRoute({ params }: ProductPageProps) {
  const { slug } = await params;

  // Товара нет — настоящая 404: раньше заглушка отдавала 200, и поисковики считали её страницей.
  // Сбой бэкенда 404 не даёт: страница рендеруется как обычно.
  if ((await getProductForRoute(slug)).status === 'not-found') {
    notFound();
  }

  return <ProductDetailPage slug={slug} />;
}

export async function generateProductMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { slug } = await params;
  const [lookup, texts] = await Promise.all([getProductForRoute(slug), fetchSiteTexts()]);
  const siteName = texts.siteName;

  // Явный 404 от бэкенда: страницу заменяет общая 404, title у неё тот же.
  if (lookup.status === 'not-found') return { title: 'Страница не найдена' };

  // Бэкенд недоступен: прежний запасной заголовок, страница отрисуется как обычно.
  if (lookup.status !== 'found') {
    return {
      title: 'Товар не найден',
      description: 'Запрашиваемый товар не найден',
    };
  }
  const product = lookup.data;

  const categoryName = product.category?.name || '';
  const parentCategoryName = product.category?.parent?.name || '';

  // Название компании — для Open Graph и описания; в <title> его добавляет корневой layout
  const brand = siteName ? ` | ${siteName}` : '';
  const pageTitle = `${product.name}${categoryName ? ` - ${categoryName}` : ''}`;
  const title = product.seoTitle || `${pageTitle}${brand}`;

  let description = product.seoDescription;
  if (!description) {
    const categoryPath = parentCategoryName
      ? `${parentCategoryName} > ${categoryName}`
      : categoryName;

    description = `Купить ${product.name}${categoryPath ? ` в категории ${categoryPath}` : ''}. Гарантия качества.${siteName ? ` ${siteName}` : ''}`;

    if (product.description) {
      const shortDesc = product.description.replace(/<[^>]*>/g, '').substring(0, 100);
      description = `${shortDesc}... ${description}`;
    }
  }

  const ogImage = product.images?.[0] || texts.ogImage.url;

  // SEO-заголовок из админки — как есть, без добавления названия компании
  return {
    title: product.seoTitle ? { absolute: product.seoTitle } : pageTitle,
    description,
    openGraph: {
      title,
      description,
      type: 'website',
      images: [{ url: ogImage, alt: product.name }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImage],
    },
  };
}
