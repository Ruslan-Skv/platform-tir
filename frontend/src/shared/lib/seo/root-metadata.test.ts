import { EMPTY_COMPANY_PROFILE, fetchCompanyProfile, resolveSiteName } from '@/shared/api/company';
import { fetchSiteSeo } from '@/shared/api/site-seo';
import type { CompanyProfile } from '@/shared/types/company-profile';

import {
  DEFAULT_SITE_DESCRIPTION,
  absoluteUrl,
  buildManifest,
  buildMetadata,
  buildOrganizationJsonLd,
  buildRootManifest,
  buildRootMetadata,
  buildSiteIcons,
  imageContentType,
  resolveSiteOrigin,
} from './index';

jest.mock('@/shared/api/company', () => ({
  ...jest.requireActual('@/shared/api/company'),
  fetchCompanyProfile: jest.fn(),
}));
jest.mock('@/shared/api/site-seo', () => ({ fetchSiteSeo: jest.fn() }));

const fetchCompanyProfileMock = fetchCompanyProfile as jest.Mock;
const fetchSiteSeoMock = fetchSiteSeo as jest.Mock;

const company = (overrides: Partial<CompanyProfile> = {}): CompanyProfile => ({
  name: 'Территория интерьерных решений',
  shortName: 'ТИР',
  city: 'Мурманск',
  phone: '8 (8152) 60-12-70',
  email: 'mail@example.ru',
  domain: 'example.ru',
  siteUrl: 'https://example.ru',
  logoUrl: '/uploads/company/brand-1.svg',
  logoDarkUrl: null,
  icon192Url: null,
  icon512Url: null,
  ...overrides,
});

const ENV_KEYS = ['NEXT_PUBLIC_SITE_URL', 'VERCEL_URL'];

function setEnv(values: Record<string, string | undefined>) {
  for (const key of ENV_KEYS) delete process.env[key];
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) process.env[key] = value;
  }
}

describe('site identity — метаданные из профиля компании', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    for (const key of ENV_KEYS) delete process.env[key];
    Object.assign(process.env, originalEnv);
    jest.clearAllMocks();
  });

  describe('resolveSiteOrigin', () => {
    it('NEXT_PUBLIC_SITE_URL важнее VERCEL_URL и профиля; слеш в конце убирается', () => {
      setEnv({ NEXT_PUBLIC_SITE_URL: 'https://env-site.ru/', VERCEL_URL: 'vercel.app' });

      expect(resolveSiteOrigin(company())).toBe('https://env-site.ru');
    });

    it('без NEXT_PUBLIC_SITE_URL — VERCEL_URL, затем адрес из профиля', () => {
      setEnv({ VERCEL_URL: 'preview.vercel.app' });
      expect(resolveSiteOrigin(company())).toBe('https://preview.vercel.app');

      setEnv({});
      expect(resolveSiteOrigin(company())).toBe('https://example.ru');
    });

    it('некорректные значения пропускаются; совсем без адреса — localhost', () => {
      setEnv({ NEXT_PUBLIC_SITE_URL: 'не адрес' });
      expect(resolveSiteOrigin(company())).toBe('https://example.ru');

      expect(resolveSiteOrigin(EMPTY_COMPANY_PROFILE)).toBe('http://localhost:3000');
      expect(resolveSiteOrigin(null)).toBe('http://localhost:3000');
    });
  });

  describe('buildMetadata', () => {
    it('название, описание и Open Graph — из профиля и SEO', () => {
      setEnv({});
      const metadata = buildMetadata(company(), 'Описание сайта');

      expect(metadata.title).toEqual({
        default: 'Территория интерьерных решений',
        template: '%s | Территория интерьерных решений',
      });
      expect(metadata.description).toBe('Описание сайта');
      expect(metadata.metadataBase?.origin).toBe('https://example.ru');
      expect(metadata.openGraph).toMatchObject({
        title: 'Территория интерьерных решений',
        siteName: 'Территория интерьерных решений',
        description: 'Описание сайта',
        locale: 'ru_RU',
      });
      expect(metadata.manifest).toBe('/manifest.webmanifest');
      expect(metadata.openGraph?.images).toEqual([
        {
          url: '/images/og-default.jpg',
          width: 1200,
          height: 630,
          alt: 'Территория интерьерных решений',
        },
      ]);
      expect(metadata.appleWebApp).toMatchObject({ capable: true, title: 'ТИР' });
    });

    it('загруженная в профиле карточка — вместо стандартной, без размеров', () => {
      const metadata = buildMetadata(company({ ogImageUrl: '/uploads/company/og.png' }), 'd');

      expect(metadata.openGraph?.images).toEqual([
        { url: '/uploads/company/og.png', alt: 'Территория интерьерных решений' },
      ]);
    });

    it('без профиля — запасной заголовок и localhost', () => {
      setEnv({});

      const metadata = buildMetadata(EMPTY_COMPANY_PROFILE, DEFAULT_SITE_DESCRIPTION);

      expect(metadata.title).toEqual({ default: 'Сайт', template: '%s | Сайт' });
      expect(metadata.metadataBase?.origin).toBe('http://localhost:3000');
      expect(metadata.appleWebApp?.title).toBe('Сайт');
    });
  });

  describe('иконки', () => {
    it('фавикон и иконки из профиля идут первыми, стандартные не подмешиваются', () => {
      const icons = buildSiteIcons(
        company({
          faviconUrl: '/brand/favicon.ico',
          icon192Url: '/uploads/company/i.webp',
          icon512Url: '/uploads/company/i512.png',
        })
      );

      expect(icons.icon).toEqual([
        { url: '/brand/favicon.ico', type: 'image/x-icon' },
        { url: '/uploads/company/i.webp', sizes: '192x192', type: 'image/webp' },
      ]);
      expect(icons.shortcut).toEqual([{ url: '/brand/favicon.ico' }]);
      expect(icons.apple).toEqual([
        { url: '/uploads/company/i512.png', sizes: '512x512', type: 'image/png' },
      ]);
    });

    it('только PWA-иконка — фавиконом становится она, запасные не подмешиваются', () => {
      const icons = buildSiteIcons(company({ icon192Url: '/uploads/company/i.png' }));

      expect(icons.icon).toEqual([
        { url: '/uploads/company/i.png', sizes: '192x192', type: 'image/png' },
      ]);
      expect(icons.shortcut).toEqual([{ url: '/uploads/company/i.png' }]);
    });

    it('без загруженных — нейтральный стандартный набор', () => {
      const icons = buildSiteIcons(company());

      expect(icons.icon).toEqual([
        { url: '/favicon.ico', sizes: '48x48' },
        { url: '/favicon.svg', type: 'image/svg+xml' },
      ]);
      expect(icons.apple).toEqual([{ url: '/icons/apple-touch-icon.png', sizes: '180x180' }]);
      expect(icons.shortcut).toEqual([{ url: '/favicon.ico' }]);
    });
  });

  describe('buildManifest', () => {
    it('название, короткое название и стандартные иконки', () => {
      const manifest = buildManifest(company(), 'Описание');

      expect(manifest).toMatchObject({
        name: 'Территория интерьерных решений',
        short_name: 'ТИР',
        description: 'Описание',
        start_url: '/',
        display: 'standalone',
        lang: 'ru',
      });
      expect(manifest.icons).toEqual([
        { src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
        { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      ]);
    });

    it('с загруженными иконками векторная не добавляется', () => {
      const manifest = buildManifest(
        company({
          icon192Url: '/uploads/company/i192.png',
          icon512Url: '/uploads/company/i512.jpg',
        }),
        'Описание'
      );

      expect(manifest.icons).toEqual([
        { src: '/uploads/company/i192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        {
          src: '/uploads/company/i192.png',
          sizes: '192x192',
          type: 'image/png',
          purpose: 'maskable',
        },
        { src: '/uploads/company/i512.jpg', sizes: '512x512', type: 'image/jpeg', purpose: 'any' },
      ]);
    });

    it('без короткого названия подставляется полное', () => {
      expect(buildManifest(company({ shortName: '' }), 'd').short_name).toBe(
        'Территория интерьерных решений'
      );
    });
  });

  describe('JSON-LD организации', () => {
    it('заполненные поля профиля, логотип дополняется доменом', () => {
      expect(buildOrganizationJsonLd(company(), 'https://example.ru')).toEqual({
        '@context': 'https://schema.org',
        '@type': 'Organization',
        name: 'Территория интерьерных решений',
        url: 'https://example.ru',
        logo: 'https://example.ru/uploads/company/brand-1.svg',
        email: 'mail@example.ru',
        telephone: '8 (8152) 60-12-70',
        address: { '@type': 'PostalAddress', addressLocality: 'Мурманск' },
      });
    });

    it('пустые поля не попадают в разметку; без названия разметки нет', () => {
      expect(
        buildOrganizationJsonLd(
          company({ shortName: '', city: ' ', phone: '', email: '', logoUrl: null }),
          'https://example.ru'
        )
      ).toEqual({
        '@context': 'https://schema.org',
        '@type': 'Organization',
        name: 'Территория интерьерных решений',
        url: 'https://example.ru',
      });
      expect(buildOrganizationJsonLd(EMPTY_COMPANY_PROFILE, 'https://example.ru')).toEqual({});
    });

    it('absoluteUrl оставляет абсолютные адреса', () => {
      expect(absoluteUrl('https://cdn.ru/a.png', 'https://example.ru')).toBe(
        'https://cdn.ru/a.png'
      );
      expect(absoluteUrl('//cdn.ru/a.png', 'https://example.ru')).toBe('//cdn.ru/a.png');
      expect(absoluteUrl('a.png', 'https://example.ru')).toBe('https://example.ru/a.png');
    });
  });

  describe('imageContentType', () => {
    it('определяет тип по расширению', () => {
      expect(imageContentType('/a.svg?v=1')).toBe('image/svg+xml');
      expect(imageContentType('/a.webp')).toBe('image/webp');
      expect(imageContentType('/a.JPG')).toBe('image/jpeg');
      expect(imageContentType('/a.unknown')).toBe('image/png');
      expect(imageContentType('/brand/favicon.ico')).toBe('image/x-icon');
    });
  });

  describe('SSR-обёртки', () => {
    it('buildRootMetadata и buildRootManifest читают профиль и SEO вместе', async () => {
      setEnv({});
      fetchCompanyProfileMock.mockResolvedValue(company());
      fetchSiteSeoMock.mockResolvedValue({
        metaTitle: 'SEO-заголовок',
        metaDescription: 'SEO-описание',
      });

      const [metadata, manifest] = await Promise.all([buildRootMetadata(), buildRootManifest()]);

      expect(fetchCompanyProfileMock).toHaveBeenCalledTimes(2);
      expect(metadata.title).toEqual({
        default: 'Территория интерьерных решений',
        template: '%s | Территория интерьерных решений',
      });
      expect(metadata.description).toBe('SEO-описание');
      expect(manifest.description).toBe('SEO-описание');
    });

    it('бэкенд недоступен — запасные название и описание', async () => {
      setEnv({});
      fetchCompanyProfileMock.mockResolvedValue(null);
      fetchSiteSeoMock.mockResolvedValue(null);

      const metadata = await buildRootMetadata();

      expect(metadata.title).toEqual({ default: 'Сайт', template: '%s | Сайт' });
      expect(metadata.description).toBe(DEFAULT_SITE_DESCRIPTION);
    });

    it('resolveSiteName обрезает пробелы', () => {
      expect(resolveSiteName(company({ name: '  Название  ' }))).toBe('Название');
    });
  });
});
