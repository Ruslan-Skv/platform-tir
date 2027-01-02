import type { MetadataRoute } from 'next';

import { EMPTY_COMPANY_PROFILE, fetchCompanyProfile } from '@/shared/api/company';
import { resolveSiteOrigin } from '@/shared/lib/seo';

/** Адрес сайта: NEXT_PUBLIC_SITE_URL, иначе — из профиля компании (SITE_URL бэкенда). */
async function getSiteOrigin(): Promise<string> {
  return resolveSiteOrigin((await fetchCompanyProfile()) ?? EMPTY_COMPANY_PROFILE);
}

export default async function robots(): Promise<MetadataRoute.Robots> {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/admin', '/admin/', '/api/'],
      },
    ],
    sitemap: `${await getSiteOrigin()}/sitemap.xml`,
  };
}
