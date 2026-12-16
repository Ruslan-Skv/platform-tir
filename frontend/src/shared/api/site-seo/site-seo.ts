import { serverFetch } from '@/shared/lib/fetch-with-timeout';
import { getServerApiBaseUrl } from '@/shared/lib/server-api-base-url';
import type { SiteSeo } from '@/shared/types/site-seo';

/** Тег кэша SEO главной страницы: его сбрасывает админка через POST /api/revalidate. */
export const SITE_SEO_CACHE_TAG = 'site-seo';

/** Ответ API → SEO: оба поля должны быть непустыми строками, иначе null. */
export function toSiteSeo(data: unknown): SiteSeo | null {
  if (!data || typeof data !== 'object') return null;
  const metaTitle = (data as SiteSeo).metaTitle?.trim();
  const metaDescription = (data as SiteSeo).metaDescription?.trim();
  return metaTitle && metaDescription ? { metaTitle, metaDescription } : null;
}

/**
 * SEO главной страницы для metadata (SSR). При ошибке или пустом ответе возвращает null —
 * страница остаётся со значениями по умолчанию.
 *
 * Кэшируется на 5 минут: с `cache: 'no-store'` запрос уходил бы на каждый рендер. Свежесть
 * не страдает: после правок админка сбрасывает кэш по тегу SITE_SEO_CACHE_TAG.
 */
export async function fetchSiteSeo(): Promise<SiteSeo | null> {
  try {
    const res = await serverFetch(`${getServerApiBaseUrl()}/site-seo`, {
      next: { revalidate: 300, tags: [SITE_SEO_CACHE_TAG] },
    } as RequestInit & { next?: { revalidate?: number; tags?: string[] } });
    if (!res.ok) return null;
    return toSiteSeo(await res.json());
  } catch {
    return null;
  }
}
