import type { Viewport } from 'next';

import { StoreProvider, ThemeInitializer } from '@/features/theme';
import { EMPTY_COMPANY_PROFILE, fetchCompanyProfile } from '@/shared/api/company';
import { fetchSitePublicModules } from '@/shared/api/site-public';
import { SitePublicConfigProvider } from '@/shared/lib/contexts/SitePublicConfigContext';
import { buildSiteBootstrapScript } from '@/shared/lib/mobile-catalog-columns-bootstrap-script';
import { buildOrganizationJsonLd, buildRootMetadata, resolveSiteOrigin } from '@/shared/lib/seo';
import { getCatalogSettingsCached } from '@/views/catalog/lib/fetch-catalog-settings-cached';

import './globals.css';

/** Название, описание, Open Graph, иконки и PWA — из профиля компании («Компания и бренд»). */
export const generateMetadata = buildRootMetadata;

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0f172a' },
  ],
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [catalogSettings, company, modules] = await Promise.all([
    getCatalogSettingsCached().catch(() => null),
    fetchCompanyProfile(),
    fetchSitePublicModules(),
  ]);
  // fallback: 1 колонка
  const serverDefaultMobileCatalogColumns =
    catalogSettings?.defaultMobileCatalogColumns === 2 ? 2 : 1;

  const profile = company ?? EMPTY_COMPANY_PROFILE;
  const organizationJsonLd = buildOrganizationJsonLd(profile, resolveSiteOrigin(profile));

  return (
    <html lang="ru" suppressHydrationWarning>
      <head>
        {/* До гидратации: тема и колонки каталога (только скрипт, без SSR-атрибута на html) */}
        <script
          dangerouslySetInnerHTML={{
            __html: buildSiteBootstrapScript(serverDefaultMobileCatalogColumns),
          }}
        />
      </head>
      <body>
        {/* Организация в schema.org — только когда название компании заполнено */}
        {Object.keys(organizationJsonLd).length > 0 ? (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
          />
        ) : null}
        {/* Профиль компании — и публичному сайту, и админке; серверное значение уходит в HTML сразу */}
        <SitePublicConfigProvider initialCompany={company ?? undefined} initialModules={modules}>
          <StoreProvider>
            <ThemeInitializer>{children}</ThemeInitializer>
          </StoreProvider>
        </SitePublicConfigProvider>
      </body>
    </html>
  );
}
