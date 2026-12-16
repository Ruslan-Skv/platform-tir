import type { Metadata } from 'next';

import { fetchSiteSeo } from '@/shared/api/site-seo';
import { serverFetch } from '@/shared/lib/fetch-with-timeout';
import { normalizeHomeSectionsVisibility } from '@/shared/lib/home-sections-visibility';
import { HomePage } from '@/widgets/home';

const SITE_NAME = 'Территория интерьерных решений';

/** Значения, когда бэкенд недоступен, — те же, что по умолчанию у настройки в админке. */
export const HOME_SEO_FALLBACK = {
  metaTitle: SITE_NAME,
  metaDescription: 'Платформа для дизайна интерьеров и покупки товаров',
} as const;

/**
 * Описание для соцсетей — как в openGraph корневого layout: описание из админки сделано
 * для сниппета в поиске и в превью ссылок не подставляется.
 */
const HOMEPAGE_OG_DESCRIPTION =
  'Двери · Окна · Потолки · Жалюзи · Мебель · Ремонт — продажа и монтаж под ключ';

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
  const seo = (await fetchSiteSeo()) ?? HOME_SEO_FALLBACK;
  return {
    title: seo.metaTitle,
    description: seo.metaDescription,
    // openGraph страницы заменяет openGraph корневого layout целиком — поэтому задаём весь
    openGraph: {
      title: seo.metaTitle,
      description: HOMEPAGE_OG_DESCRIPTION,
      url: '/',
      siteName: SITE_NAME,
      locale: 'ru_RU',
      type: 'website',
      images: [
        {
          url: '/images/og-default.jpg',
          width: 1200,
          height: 630,
          alt: `${SITE_NAME} — 601270.ru`,
        },
      ],
    },
  };
}
