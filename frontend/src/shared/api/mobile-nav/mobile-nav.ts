import { NAVIGATION_CACHE_TAG } from '@/shared/api/navigation';
import { apiFetch } from '@/shared/lib/api-fetch';
import { serverFetch } from '@/shared/lib/fetch-with-timeout';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

export type MobileNavItemKind = 'nav' | 'system';
export type MobileNavPlacement = 'bottom' | 'more';

/**
 * Вариант мобильного меню — где открывается блок «Прочее».
 * bottom-more — кнопкой «Прочее» в нижней панели (список раскрывается над панелью);
 * header-burger — кнопкой-бургером в шапке (список раскрывается под ней, а в нижней
 * панели на месте «Прочее» стоит ещё одна кнопка меню).
 */
export type MobileNavVariant = 'bottom-more' | 'header-burger';

export const DEFAULT_MOBILE_NAV_VARIANT: MobileNavVariant = 'bottom-more';

/** Значение варианта из ответа API: неизвестное (бэкенд старее) — вариант по умолчанию. */
export function resolveMobileNavVariant(value: unknown): MobileNavVariant {
  return value === 'header-burger' ? 'header-burger' : DEFAULT_MOBILE_NAV_VARIANT;
}

/** Лимит кнопок нижней панели по варианту меню (тот же, что на бэкенде). */
export const MOBILE_NAV_MAX_BOTTOM_ITEMS: Record<MobileNavVariant, number> = {
  'bottom-more': 5,
  // «Прочее» в панели нет — на его месте шестая кнопка меню
  'header-burger': 6,
};

/** Кнопка мобильного меню (GET /mobile-nav): ссылка на пункт меню либо служебная кнопка. */
export interface MobileNavItem {
  /** `nav:<id пункта меню>` или `system:<код>` — стабильный ключ для React. */
  key: string;
  kind: MobileNavItemKind;
  placement: MobileNavPlacement;
  /** Подпись на кнопке: заданная в админке либо название пункта меню. */
  label: string;
  /** Иконка кнопки-ссылки: ключ из navigationIconMap либо URL картинки; null — иконка по умолчанию. */
  icon: string | null;
  /** Адрес кнопки-ссылки; у служебных кнопок null. */
  href: string | null;
  navigationItemId: string | null;
  /** Код служебной кнопки: compare, favorites, cart, chat-support, measurement, callback, admin. */
  systemCode: string | null;
}

export interface MobileNavLayout {
  /** Кнопки нижней панели по порядку. */
  bottom: MobileNavItem[];
  /** Кнопки блока «Прочее» по порядку. */
  more: MobileNavItem[];
  /** Где открывается «Прочее»: кнопкой в нижней панели или бургером в шапке. */
  variant: MobileNavVariant;
}

/** Ответ API → раскладка; null, если ответ не про раскладку. */
export function normalizeMobileNavLayout(value: unknown): MobileNavLayout | null {
  if (!value || typeof value !== 'object') return null;
  const { bottom, more, variant } = value as Partial<MobileNavLayout>;
  if (!Array.isArray(bottom) || !Array.isArray(more)) return null;
  return {
    bottom,
    more,
    // Бэкенд старее и не знает варианта — показываем как раньше
    variant: resolveMobileNavVariant(variant),
  };
}

/**
 * Загружает раскладку мобильного меню для SSR (layout): при перезагрузке нижняя панель
 * сразу отрисована нужными кнопками, без перестроения после загрузки.
 * При ошибке или пустом ответе возвращает null — остаётся раскладка по умолчанию.
 *
 * Кэшируется на 60 с вместе с навигацией (тот же тег): после правок в админке кэш сбрасывается
 * по тегу NAVIGATION_CACHE_TAG, а на клиенте раскладку обновляет MobileNavProvider.
 */
export async function fetchMobileNavLayout(apiUrl: string): Promise<MobileNavLayout | null> {
  try {
    const res = await serverFetch(`${apiUrl}/mobile-nav`, {
      next: { revalidate: 60, tags: [NAVIGATION_CACHE_TAG] },
    } as RequestInit & { next?: { revalidate?: number; tags?: string[] } });
    if (!res.ok) return null;
    return normalizeMobileNavLayout(await res.json());
  } catch {
    return null;
  }
}

/** Актуальная раскладка мобильного меню (клиент). */
export async function getMobileNavLayout(): Promise<MobileNavLayout> {
  const res = await apiFetch(`${API_URL}/mobile-nav`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Не удалось загрузить мобильное меню');
  const layout = normalizeMobileNavLayout(await res.json());
  if (!layout) throw new Error('Некорректный ответ мобильного меню');
  return layout;
}
