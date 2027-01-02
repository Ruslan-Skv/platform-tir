import type { CompanyProfile } from '@/shared/types/company-profile';

/**
 * Данные организации для schema.org (JSON-LD в корневом layout).
 * Пустые поля профиля в разметку не попадают.
 */
export function buildOrganizationJsonLd(
  company: CompanyProfile,
  origin: string
): Record<string, unknown> {
  const name = company.name.trim();
  if (!name) return {};
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name,
    url: origin,
    ...(company.logoUrl ? { logo: absoluteUrl(company.logoUrl, origin) } : {}),
    ...(company.email.trim() ? { email: company.email.trim() } : {}),
    ...(company.phone.trim() ? { telephone: company.phone.trim() } : {}),
    ...(company.city.trim()
      ? { address: { '@type': 'PostalAddress', addressLocality: company.city.trim() } }
      : {}),
  };
}

/** Относительный адрес (/uploads/...) дополняем доменом сайта, абсолютный оставляем как есть. */
export function absoluteUrl(url: string, origin: string): string {
  if (/^https?:\/\//i.test(url) || url.startsWith('//')) return url;
  return `${origin}${url.startsWith('/') ? '' : '/'}${url}`;
}

/** MIME-тип по расширению — для иконок, загруженных в профиле компании. */
export function imageContentType(url: string): string {
  const ext = url.split('?')[0]?.split('#')[0]?.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'svg':
      return 'image/svg+xml';
    case 'webp':
      return 'image/webp';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'ico':
      return 'image/x-icon';
    default:
      return 'image/png';
  }
}
