import { apiFetch } from '@/shared/lib/api-fetch';
import { nestMessageFromBody } from '@/shared/lib/nest-error-message';

import {
  MOBILE_NAV_MAX_BOTTOM_ITEMS,
  type MobileNavItem,
  type MobileNavVariant,
  resolveMobileNavVariant,
} from './mobile-nav';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

/** Кнопка мобильного меню для админки: с исходным названием и пояснением. */
export interface AdminMobileNavItem extends MobileNavItem {
  /** Исходное название: пункта меню либо стандартная подпись служебной кнопки. */
  name: string;
  /** Своя подпись, заданная в админке; null — берётся название пункта меню. */
  customLabel: string | null;
  /** Когда кнопка показывается не всем — пояснение. */
  note: string | null;
}

export interface AdminMobileNavLayout {
  bottom: AdminMobileNavItem[];
  more: AdminMobileNavItem[];
  /** Где открывается «Прочее»: кнопкой в нижней панели или бургером в шапке. */
  variant: MobileNavVariant;
  /** Лимит кнопок нижней панели для текущего варианта. */
  maxBottomItems: number;
}

/** Кнопка в сохраняемой раскладке: ссылка на пункт меню либо служебная кнопка. */
export type MobileNavItemRef =
  | {
      kind: 'nav';
      navigationItemId: string;
      /** null — название пункта меню. */
      label: string | null;
      /** null — иконка по умолчанию. */
      icon: string | null;
    }
  | { kind: 'system'; systemCode: string };

export interface SaveMobileNavLayoutPayload {
  bottom: MobileNavItemRef[];
  more: MobileNavItemRef[];
  /** Не передан — на сервере остаётся прежний вариант. */
  variant?: MobileNavVariant;
}

function toErrorText(err: unknown, fallback: string): string {
  return nestMessageFromBody(err) || fallback;
}

/** Ответ API → раскладка для админки; null, если ответ не про раскладку. */
export function normalizeAdminMobileNavLayout(value: unknown): AdminMobileNavLayout | null {
  if (!value || typeof value !== 'object') return null;
  const {
    bottom,
    more,
    variant: rawVariant,
    maxBottomItems,
  } = value as Partial<AdminMobileNavLayout>;
  if (!Array.isArray(bottom) || !Array.isArray(more)) return null;
  const variant = resolveMobileNavVariant(rawVariant);
  return {
    bottom,
    more,
    variant,
    maxBottomItems:
      typeof maxBottomItems === 'number' ? maxBottomItems : MOBILE_NAV_MAX_BOTTOM_ITEMS[variant],
  };
}

/** Раскладка мобильного меню для админки. */
export async function getAdminMobileNavLayout(
  authHeaders: HeadersInit
): Promise<AdminMobileNavLayout> {
  const res = await apiFetch(`${API_URL}/admin/navigation/mobile-nav`, {
    headers: { 'Content-Type': 'application/json', ...authHeaders },
  });
  if (!res.ok) throw new Error('Не удалось загрузить мобильное меню');
  const layout = normalizeAdminMobileNavLayout(await res.json());
  if (!layout) throw new Error('Некорректный ответ мобильного меню');
  return layout;
}

/** Полностью заменяет раскладку: порядок в списках — порядок кнопок. */
export async function saveAdminMobileNavLayout(
  payload: SaveMobileNavLayoutPayload,
  authHeaders: HeadersInit
): Promise<AdminMobileNavLayout> {
  const res = await apiFetch(`${API_URL}/admin/navigation/mobile-nav`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...authHeaders },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(toErrorText(err, 'Ошибка сохранения'));
  }
  const layout = normalizeAdminMobileNavLayout(await res.json());
  if (!layout) throw new Error('Некорректный ответ мобильного меню');
  return layout;
}
