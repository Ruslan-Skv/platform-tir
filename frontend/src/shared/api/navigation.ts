import { apiFetch } from '@/shared/lib/api-fetch';
import { serverFetch } from '@/shared/lib/fetch-with-timeout';
import type { NavigationItem } from '@/shared/types/navigation';

/** Формат пункта навигации с бэкенда (GET /navigation) */
export interface NavItemFromApi {
  id: string;
  name: string;
  href: string;
  sortOrder: number;
  hasDropdown: boolean;
  dropdownItems?: Array<{
    id: string;
    name: string;
    href: string;
    sortOrder: number;
    icon: string | null;
    submenu: Array<{ id: string; name: string; href: string; sortOrder: number }>;
  }>;
}

export function mapApiItemToNavItem(item: NavItemFromApi): NavigationItem {
  return {
    name: item.name,
    href: item.href || '#',
    hasDropdown: item.hasDropdown === true,
    dropdownItems: item.dropdownItems?.length ? item.dropdownItems : undefined,
  };
}

/** Тег кэша навигации: его сбрасывает админка меню через POST /api/revalidate. */
export const NAVIGATION_CACHE_TAG = 'navigation';

/**
 * Сбрасывает SSR-кэш навигации и мобильного меню (тег fetchNavigation и fetchMobileNavLayout
 * в layout), чтобы правки сразу попали в HTML всех страниц. Ответа не ждём: на сохранение
 * он не влияет.
 */
export function revalidateNavigationCache(): void {
  apiFetch('/api/revalidate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tags: [NAVIGATION_CACHE_TAG] }),
  }).catch((e) => console.warn('Revalidate navigation failed:', e));
}

/**
 * Загружает навигацию с бэкенда для SSR (layout). При ошибке или пустом ответе возвращает null.
 *
 * Кэшируется на 60 с. С `cache: 'no-store'` layout делал динамическими все страницы сайта,
 * и `export const revalidate` на них не работал. Свежесть меню не страдает: после правок
 * админка сбрасывает кэш по тегу NAVIGATION_CACHE_TAG, а на клиенте меню обновляет NavigationContext.
 */
export async function fetchNavigation(apiUrl: string): Promise<NavigationItem[] | null> {
  try {
    const res = await serverFetch(`${apiUrl}/navigation`, {
      next: { revalidate: 60, tags: [NAVIGATION_CACHE_TAG] },
    } as RequestInit & { next?: { revalidate?: number; tags?: string[] } });
    if (!res.ok) return null;
    const data: NavItemFromApi[] = await res.json();
    if (!Array.isArray(data) || data.length === 0) return null;
    return data.map(mapApiItemToNavItem);
  } catch {
    return null;
  }
}
