import type { CompanyProfile } from '@/shared/types/company-profile';

/** Адрес сайта из окружения (NEXT_PUBLIC_SITE_URL → VERCEL_URL); пусто, если не задан. */
export function siteOriginFromEnv(): string {
  const candidates = [
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
  ];
  for (const candidate of candidates) {
    const raw = candidate?.trim();
    if (!raw) continue;
    try {
      return new URL(raw).toString().replace(/\/+$/, '');
    } catch {
      /* некорректный адрес — берём следующий */
    }
  }
  return '';
}

/**
 * Публичный адрес сайта (без слеша в конце): NEXT_PUBLIC_SITE_URL → VERCEL_URL → адрес
 * из профиля компании → localhost. Некорректное значение пропускается.
 */
export function resolveSiteOrigin(company?: Pick<CompanyProfile, 'siteUrl'> | null): string {
  return siteOriginFromEnv() || safeOrigin(company?.siteUrl) || 'http://localhost:3000';
}

function safeOrigin(candidate: string | undefined): string {
  const raw = candidate?.trim();
  if (!raw) return '';
  try {
    return new URL(raw).toString().replace(/\/+$/, '');
  } catch {
    return '';
  }
}
