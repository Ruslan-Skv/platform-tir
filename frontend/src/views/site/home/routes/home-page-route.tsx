import type { Metadata } from 'next';

import {
  EMPTY_COMPANY_PROFILE,
  FALLBACK_SITE_TITLE,
  fetchCompanyProfile,
  resolveSiteName,
} from '@/shared/api/company';
import { fetchSiteSeo } from '@/shared/api/site-seo';
import { serverFetch } from '@/shared/lib/fetch-with-timeout';
import { normalizeHomeSectionsVisibility } from '@/shared/lib/home-sections-visibility';
import { DEFAULT_SITE_DESCRIPTION, resolveOgImage } from '@/shared/lib/seo';
import { HomePage } from '@/widgets/home';

/** Значения, когда бэкенд недоступен: те же, что у корневого layout без профиля. */
export const HOME_SEO_FALLBACK = {
  metaTitle: FALLBACK_SITE_TITLE,
  metaDescription: DEFAULT_SITE_DESCRIPTION,
} as const;

function apiUrl(path: string): string {
  const apiBase = process.env.API_INTERNAL_URL || 'http://localhost:3001';
  const base = apiBase.replace(/\/$/, '');
  return base.endsWith('/api/v1') ? `${base}${path}` : `${base}/api/v1${path}`;
}

async function getHeroData() {
  try {
    const res = await serverFetch(apiUrl('/home/hero'), { cache: 'no-store' });
    if (res.ok) return await res.json();
  } catch {
    // ignore
  }
  return null;
}

async function getSectionsVisibility() {
  try {
    const res = await serverFetch(apiUrl('/home/sections'), { cache: 'no-store' });
    if (res.ok) return normalizeHomeSectionsVisibility(await res.json());
  } catch {
    // ignore
  }
  return undefined;
}

export default async function HomePageRoute() {
  const [heroData, sectionsVisibility] = await Promise.all([
    getHeroData(),
    getSectionsVisibility(),
  ]);

  return <HomePage initialHeroData={heroData} initialSectionsVisibility={sectionsVisibility} />;
}

/**
 * SEO главной страницы: title и description редактируются в админке («SEO главной страницы»).
 * Остальные страницы задают заголовок сами. Сбой бэкенда оставляет значения по умолчанию.
 */
export async function generateHomePageMetadata(): Promise<Metadata> {
  const [seo, company] = await Promise.all([fetchSiteSeo(), fetchCompanyProfile()]);
  const siteName = resolveSiteName(company ?? EMPTY_COMPANY_PROFILE);
  const metaTitle = seo?.metaTitle || siteName;
  const metaDescription = seo?.metaDescription || DEFAULT_SITE_DESCRIPTION;
  return {
    // absolute: SEO-заголовок главной задаётся в админке целиком, суффикс не добавляется
    title: { absolute: metaTitle },
    description: metaDescription,
    // openGraph страницы заменяет openGraph корневого layout целиком — поэтому задаём весь
    openGraph: {
      title: metaTitle,
      description: metaDescription,
      url: '/',
      siteName,
      locale: 'ru_RU',
      type: 'website',
      images: [{ ...resolveOgImage(company ?? EMPTY_COMPANY_PROFILE), alt: metaTitle }],
    },
  };
}
