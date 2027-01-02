import { apiFetch } from '@/shared/lib/api-fetch';
import { serverFetch } from '@/shared/lib/fetch-with-timeout';
import { normalizeInstanceModules } from '@/shared/lib/instance-modules';
import { getServerApiBaseUrl } from '@/shared/lib/server-api-base-url';
import type { CompanyProfile } from '@/shared/types/company-profile';
import {
  ALL_MODULES_ENABLED,
  type EffectiveInstanceModules,
} from '@/shared/types/instance-modules';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

/** Украшение из публичной конфигурации: период показа проверяется на клиенте. */
export interface SitePublicDecoration {
  code: string;
  startsAt: string | null;
  endsAt: string | null;
  /** Вариант украшения (например, вид гирлянды); null — у украшения нет вариантов. */
  variant: string | null;
}

/**
 * Вариант отображения меню публичного сайта на телефоне (≤768px).
 * classic — шапка и нижнее меню сплошными полосами у краёв экрана;
 * floating — при прокрутке они превращаются в плавающие «пилюли» с матовым стеклом, а поиск,
 * «Назад» и «Записаться на замер» открепляются от шапки в кнопки-иконки под ней.
 */
export type MobileViewVariant = 'classic' | 'floating';

export interface SitePublicConfig {
  rolesShowAdminLinkDesktop: string[];
  rolesShowAdminLinkMobile: string[];
  /** Совпадает с rolesShowAdminLinkDesktop (обратная совместимость). */
  rolesShowAdminLink?: string[];
  /** Вариант шапки публичного сайта (десктоп): classic | sticky. */
  headerVariant?: 'classic' | 'sticky';
  /** Вариант отображения меню на телефоне: classic | floating. */
  mobileViewVariant?: MobileViewVariant;
  /** Активные украшения публичного сайта (снег и т.п.). */
  decorations?: SitePublicDecoration[];
  /** Профиль компании (тот же ответ, что GET /company-profile); у старого бэкенда отсутствует. */
  company?: CompanyProfile;
  /** Выключенные модули (тот же ответ, что GET /site-public/modules); у старого бэкенда отсутствует. */
  modules?: EffectiveInstanceModules;
}

/** Тег кэша модулей: его сбрасывает админка после включения или выключения модуля. */
export const SITE_PUBLIC_MODULES_CACHE_TAG = 'site-public-modules';

/**
 * Выключенные модули для SSR публичных страниц (страница выключенного раздела отдаёт 404).
 * Кэш 5 минут; при недоступном бэкенде считаем, что включены все — сайт не теряет разделы.
 */
export async function fetchSitePublicModules(): Promise<EffectiveInstanceModules> {
  try {
    const res = await serverFetch(`${getServerApiBaseUrl()}/site-public/modules`, {
      next: { revalidate: 300, tags: [SITE_PUBLIC_MODULES_CACHE_TAG] },
    } as RequestInit & { next?: { revalidate?: number; tags?: string[] } });
    if (!res.ok) return ALL_MODULES_ENABLED;
    return normalizeInstanceModules(await res.json());
  } catch {
    return ALL_MODULES_ENABLED;
  }
}

/**
 * Сбрасывает кэш модулей и страниц выключенных разделов, чтобы 404 (или наоборот страница)
 * появился сразу. Ответа не ждём.
 */
export function revalidateSitePublicModules(publicPaths: string[] = []): void {
  apiFetch('/api/revalidate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tags: [SITE_PUBLIC_MODULES_CACHE_TAG], paths: publicPaths }),
  }).catch((e) => console.warn('Revalidate site modules failed:', e));
}

/** Публичная конфигурация сайта (без авторизации). */
export async function getSitePublicConfig(): Promise<SitePublicConfig> {
  const res = await apiFetch(`${API_URL}/site-public/config`);
  if (!res.ok) throw new Error('Не удалось загрузить конфигурацию');
  return res.json();
}
