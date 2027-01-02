import { cache } from 'react';

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import type { BlogPost } from '@/shared/api/blog';
import { apiFetchLookup } from '@/shared/lib/api-error';
import { fetchSiteTexts } from '@/shared/lib/seo';
import { getServerApiBaseUrl } from '@/shared/lib/server-api-base-url';
import { BlogPostPage } from '@/views/blog/ui/BlogPostPage';

const API_URL = getServerApiBaseUrl();

interface BlogPostPageProps {
  params: Promise<{ slug: string }>;
}

/** Один запрос записи на рендер — для страницы и для метаданных. */
const getBlogPostForRoute = cache((slug: string) =>
  apiFetchLookup<BlogPost>(`${API_URL}/blog/posts/slug/${slug}`, { next: { revalidate: 60 } })
);

export default async function BlogPostPageRoute({ params }: BlogPostPageProps) {
  const { slug } = await params;

  // Записи нет — настоящая 404: раньше заглушка отдавала 200, и поисковики считали её страницей.
  // Сбой бэкенда 404 не даёт: страница рендеруется как обычно.
  if ((await getBlogPostForRoute(slug)).status === 'not-found') {
    notFound();
  }

  return <BlogPostPage slug={slug} />;
}

export async function generateBlogPostMetadata({ params }: BlogPostPageProps): Promise<Metadata> {
  const { slug } = await params;
  const [lookup, texts] = await Promise.all([getBlogPostForRoute(slug), fetchSiteTexts()]);
  const siteName = texts.siteName;

  // Явный 404 от бэкенда: страницу заменяет общая 404, title у неё тот же.
  if (lookup.status === 'not-found') return { title: 'Страница не найдена' };

  // Бэкенд недоступен: прежний запасной заголовок, страница отрисуется как обычно.
  if (lookup.status !== 'found') {
    return {
      title: 'Запись не найдена',
      description: 'Запрашиваемая запись не найдена',
    };
  }
  const post = lookup.data;

  // SEO-заголовок из админки — как есть; иначе название записи + название компании
  const brandSuffix = siteName ? ` | ${siteName}` : '';
  const title = post.seoTitle || `${post.title}${brandSuffix}`;
  const description =
    post.seoDescription || post.excerpt || post.content?.replace(/<[^>]*>/g, '').slice(0, 160);

  const ogImage = post.featuredImage || texts.ogImage.url;

  return {
    title: post.seoTitle ? { absolute: post.seoTitle } : post.title,
    description,
    openGraph: {
      title,
      description,
      type: 'article',
      publishedTime: post.publishedAt ?? undefined,
      images: [{ url: ogImage, alt: post.featuredImageAlt?.trim() || post.title }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImage],
    },
  };
}
