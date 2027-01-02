import type { Metadata, MetadataRoute } from 'next';

import {
  EMPTY_COMPANY_PROFILE,
  fetchCompanyProfile,
  resolveShortSiteName,
  resolveSiteName,
} from '@/shared/api/company';
import { fetchSiteSeo } from '@/shared/api/site-seo';
import type { CompanyProfile } from '@/shared/types/company-profile';

import { imageContentType } from './organization';
import { resolveSiteOrigin } from './site-origin';

/** Описание сайта, когда SEO главной страницы не заполнено или бэкенд недоступен. */
export const DEFAULT_SITE_DESCRIPTION = 'Платформа для дизайна интерьеров и покупки товаров';

type IconEntry = { url: string; sizes?: string; type?: string };

/** Стандартная карточка для соцсетей: нейтральная, без бренда. */
export const DEFAULT_OG_IMAGE = {
  url: '/images/og-default.jpg',
  width: 1200,
  height: 630,
} as const;

export interface OgImage {
  url: string;
  /** Размеры известны только у стандартной карточки; загруженную мессенджер меряет сам */
  width?: number;
  height?: number;
}

/** Карточка для соцсетей: загруженная в профиле компании или стандартная. */
export function resolveOgImage(company: CompanyProfile): OgImage {
  return company.ogImageUrl ? { url: company.ogImageUrl } : { ...DEFAULT_OG_IMAGE };
}

/**
 * Иконки сайта. Загруженные в профиле компании идут первыми — роботы поисковиков берут
 * первую подходящую ссылку. Без них — нейтральный стандартный набор: `/favicon.ico` понимают
 * все, включая робота Яндекса, который не читает SVG.
 */
export function buildSiteIcons(company: CompanyProfile): NonNullable<Metadata['icons']> {
  const icon: IconEntry[] = [];
  if (company.faviconUrl) {
    icon.push({ url: company.faviconUrl, type: imageContentType(company.faviconUrl) });
  }
  if (company.icon192Url) {
    icon.push({
      url: company.icon192Url,
      sizes: '192x192',
      type: imageContentType(company.icon192Url),
    });
  }
  if (!company.faviconUrl && !company.icon192Url) {
    icon.push(
      { url: '/favicon.ico', sizes: '48x48' },
      { url: '/favicon.svg', type: 'image/svg+xml' }
    );
  }

  return {
    icon,
    shortcut: [{ url: company.faviconUrl || company.icon192Url || '/favicon.ico' }],
    apple: company.icon512Url
      ? [{ url: company.icon512Url, sizes: '512x512', type: imageContentType(company.icon512Url) }]
      : [{ url: '/icons/apple-touch-icon.png', sizes: '180x180' }],
  };
}

/** Название сайта в `<title>`: заголовок страницы + « | Название компании» (или только название). */
export function buildTitle(siteName: string): NonNullable<Metadata['title']> {
  return { default: siteName, template: `%s | ${siteName}` };
}

/** Метаданные корневого layout: название, описание, Open Graph, иконки, PWA. */
export function buildMetadata(company: CompanyProfile, description: string): Metadata {
  const siteName = resolveSiteName(company);
  const origin = resolveSiteOrigin(company);
  return {
    metadataBase: new URL(origin),
    title: buildTitle(siteName),
    description,
    openGraph: {
      title: siteName,
      description,
      url: '/',
      siteName,
      locale: 'ru_RU',
      type: 'website',
      images: [{ ...resolveOgImage(company), alt: siteName }],
    },
    twitter: {
      card: 'summary_large_image',
    },
    icons: buildSiteIcons(company),
    manifest: '/manifest.webmanifest',
    appleWebApp: {
      capable: true,
      title: resolveShortSiteName(company),
      statusBarStyle: 'default',
    },
    other: {
      'mobile-web-app-capable': 'yes',
    },
  };
}

/** Манифест PWA: название и иконки — из профиля компании. */
export function buildManifest(
  company: CompanyProfile,
  description: string
): MetadataRoute.Manifest {
  const icon192 = company.icon192Url || '/icons/icon-192.png';
  const icon512 = company.icon512Url || '/icons/icon-512.png';
  const icons: MetadataRoute.Manifest['icons'] = [
    // Векторная иконка — только стандартная; для загруженных достаточно растровых
    ...(company.icon192Url
      ? []
      : [{ src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' as const }]),
    // Иконка 192×192 подходит и для обычного, и для «маскируемого» значка — по записи на каждый
    // способ использования (Next не принимает «any maskable» одной строкой)
    { src: icon192, sizes: '192x192', type: imageContentType(icon192), purpose: 'any' },
    { src: icon192, sizes: '192x192', type: imageContentType(icon192), purpose: 'maskable' },
    { src: icon512, sizes: '512x512', type: imageContentType(icon512), purpose: 'any' },
  ];
  return {
    name: resolveSiteName(company),
    short_name: resolveShortSiteName(company),
    description,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait-primary',
    theme_color: '#0f172a',
    background_color: '#ffffff',
    lang: 'ru',
    icons,
  };
}

/** Профиль компании и SEO главной страницы — общие данные для metadata и manifest. */
export async function fetchSiteIdentity(): Promise<{
  company: CompanyProfile;
  description: string;
}> {
  const [company, seo] = await Promise.all([fetchCompanyProfile(), fetchSiteSeo()]);
  return {
    company: company ?? EMPTY_COMPANY_PROFILE,
    description: seo?.metaDescription || DEFAULT_SITE_DESCRIPTION,
  };
}

export async function buildRootMetadata(): Promise<Metadata> {
  const { company, description } = await fetchSiteIdentity();
  return buildMetadata(company, description);
}

export async function buildRootManifest(): Promise<MetadataRoute.Manifest> {
  const { company, description } = await fetchSiteIdentity();
  return buildManifest(company, description);
}
