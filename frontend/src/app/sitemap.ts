import type { MetadataRoute } from 'next';

import { EMPTY_COMPANY_PROFILE, fetchCompanyProfile } from '@/shared/api/company';
import { apiFetch } from '@/shared/lib/api-fetch';
import { resolveSiteOrigin } from '@/shared/lib/seo';
import { getServerApiBaseUrl } from '@/shared/lib/server-api-base-url';

const API_URL = getServerApiBaseUrl();

interface SitemapCategoryRow {
  slug: string;
  parentSlug: string | null;
  updatedAt?: string;
}

interface SitemapProductRow {
  slug: string;
  updatedAt?: string;
}

/** Домен сайта: NEXT_PUBLIC_SITE_URL, иначе — из профиля компании (SITE_URL бэкенда). */
async function getSiteOrigin(): Promise<string> {
  return resolveSiteOrigin((await fetchCompanyProfile()) ?? EMPTY_COMPANY_PROFILE);
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteOrigin = await getSiteOrigin();
  const entries: MetadataRoute.Sitemap = [
    {
      url: `${siteOrigin}/catalog/products`,
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${siteOrigin}/stretch-ceilings`,
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    {
      url: `${siteOrigin}/blinds`,
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    {
      url: `${siteOrigin}/furniture`,
      changeFrequency: 'weekly',
      priority: 0.8,
    },
  ];

  try {
    const res = await apiFetch(`${API_URL}/products/catalog/sitemap-data`, {
      next: { revalidate: 3600 },
    });
    if (res.ok) {
      const data = (await res.json()) as {
        categories?: SitemapCategoryRow[];
        products?: SitemapProductRow[];
      };

      for (const cat of data.categories ?? []) {
        const path = cat.parentSlug
          ? `/catalog/products/${cat.parentSlug}/${cat.slug}`
          : `/catalog/products/${cat.slug}`;
        entries.push({
          url: `${siteOrigin}${path}`,
          lastModified: cat.updatedAt ? new Date(cat.updatedAt) : undefined,
          changeFrequency: 'daily',
          priority: cat.parentSlug ? 0.75 : 0.85,
        });
      }

      for (const product of data.products ?? []) {
        if (!product.slug) continue;
        entries.push({
          url: `${siteOrigin}/product/${product.slug}`,
          lastModified: product.updatedAt ? new Date(product.updatedAt) : undefined,
          changeFrequency: 'weekly',
          priority: 0.7,
        });
      }
    }
  } catch {
    // частичный sitemap
  }

  return entries;
}
