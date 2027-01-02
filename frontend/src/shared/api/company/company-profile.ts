import { serverFetch } from '@/shared/lib/fetch-with-timeout';
import { getServerApiBaseUrl } from '@/shared/lib/server-api-base-url';
import type { CompanyProfile } from '@/shared/types/company-profile';

/** Тег кэша профиля: его сбрасывает админка через POST /api/revalidate. */
export const COMPANY_PROFILE_CACHE_TAG = 'company-profile';

/** Название, пока профиль не заполнен: сайт не должен остаться без заголовка. */
export const FALLBACK_SITE_TITLE = 'Сайт';

/** Пустой профиль: бэкенд недоступен или экземпляр ещё не настроен. Ничего брендового. */
export const EMPTY_COMPANY_PROFILE: CompanyProfile = {
  name: '',
  shortName: '',
  city: '',
  phone: '',
  email: '',
  domain: '',
  siteUrl: '',
  logoUrl: null,
  logoDarkUrl: null,
  brandPreset: '',
  icon192Url: null,
  icon512Url: null,
  faviconUrl: null,
  ogImageUrl: null,
  yandexMetrikaCounterId: null,
};

const STRING_FIELDS = ['name', 'shortName', 'city', 'phone', 'email', 'domain', 'siteUrl'] as const;
const NULLABLE_FIELDS = ['logoUrl', 'logoDarkUrl', 'icon192Url', 'icon512Url'] as const;
/** Появились позже остальных полей: старый бэкенд их не присылает — считаем пустыми, а не ломаем сайт */
const LATER_NULLABLE_FIELDS = ['faviconUrl', 'ogImageUrl', 'yandexMetrikaCounterId'] as const;

/** Ответ API → профиль; неполный ответ (старый бэкенд, ошибка) даёт null. */
export function toCompanyProfile(data: unknown): CompanyProfile | null {
  if (!data || typeof data !== 'object') return null;
  const source = data as Record<string, unknown>;

  const profile: Partial<Record<keyof CompanyProfile, string | null>> = {};
  for (const key of STRING_FIELDS) {
    const value = source[key];
    if (typeof value !== 'string') return null;
    profile[key] = value;
  }
  for (const key of NULLABLE_FIELDS) {
    const value = source[key];
    if (value !== null && typeof value !== 'string') return null;
    profile[key] = value;
  }
  for (const key of LATER_NULLABLE_FIELDS) {
    const value = source[key];
    if (value !== undefined && value !== null && typeof value !== 'string') return null;
    profile[key] = typeof value === 'string' ? value : null;
  }
  // Пресет появился позже остальных полей: старый бэкенд его не присылает — считаем пустым
  profile.brandPreset = typeof source.brandPreset === 'string' ? source.brandPreset : '';
  // Все поля перечислены в STRING_FIELDS и NULLABLE_FIELDS — приведение типа безопасно.
  return profile as CompanyProfile;
}

/** Название для заголовков: короткое → полное → запасное. */
export function resolveSiteName(company: CompanyProfile): string {
  return company.name.trim() || FALLBACK_SITE_TITLE;
}

/** Название для логотипа и PWA: короткое → полное → запасное. */
export function resolveShortSiteName(company: CompanyProfile): string {
  return company.shortName.trim() || company.name.trim() || FALLBACK_SITE_TITLE;
}

/**
 * Профиль компании для SSR (metadata, manifest, JSON-LD). При ошибке возвращает null —
 * вызывающий код подставляет EMPTY_COMPANY_PROFILE.
 *
 * Кэшируется на 5 минут, как SEO главной страницы; после правок админка сбрасывает кэш
 * по тегу COMPANY_PROFILE_CACHE_TAG.
 */
export async function fetchCompanyProfile(): Promise<CompanyProfile | null> {
  try {
    const res = await serverFetch(`${getServerApiBaseUrl()}/company-profile`, {
      next: { revalidate: 300, tags: [COMPANY_PROFILE_CACHE_TAG] },
    } as RequestInit & { next?: { revalidate?: number; tags?: string[] } });
    if (!res.ok) return null;
    return toCompanyProfile(await res.json());
  } catch {
    return null;
  }
}
