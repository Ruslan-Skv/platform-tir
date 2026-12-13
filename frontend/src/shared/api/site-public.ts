import { apiFetch } from '@/shared/lib/api-fetch';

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
}

/** Публичная конфигурация сайта (без авторизации). */
export async function getSitePublicConfig(): Promise<SitePublicConfig> {
  const res = await apiFetch(`${API_URL}/site-public/config`);
  if (!res.ok) throw new Error('Не удалось загрузить конфигурацию');
  return res.json();
}
