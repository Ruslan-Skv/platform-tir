'use client';

import { useCallback } from 'react';

import { usePathname } from 'next/navigation';

import { useUserAuth } from '@/features/auth/context/UserAuthContext';
import { useFormContext } from '@/features/forms';
import type { MobileNavItem, MobileNavVariant } from '@/shared/api/mobile-nav';
import { resolveAdminHomePathForRole } from '@/shared/config/admin-resources';
import { useMobileNavLayout } from '@/shared/lib/contexts/MobileNavContext';
import { useSitePublicConfig } from '@/shared/lib/contexts/SitePublicConfigContext';
import { useCart, useCompare, useWishlist } from '@/shared/lib/hooks';
import { getSafeHref } from '@/shared/lib/sanitize';
import { useChatSupportOpen } from '@/widgets/chat-support';

import type { ActionEntry, LinkEntry, NavEntry } from './navEntry';

/** Служебные кнопки-ссылки: код кнопки → адрес страницы. */
const SYSTEM_LINK_HREFS: Record<string, string> = {
  compare: '/compare',
  favorites: '/favorites',
  cart: '/cart',
};

export interface MobileNavEntries {
  /** Где открывается «Прочее»: кнопкой в нижней панели или бургером в шапке. */
  variant: MobileNavVariant;
  /** Кнопки нижней панели по порядку. */
  bottom: NavEntry[];
  /** Кнопки блока «Прочее» по порядку. */
  more: NavEntry[];
  /** Активна ли кнопка-ссылка: адрес совпадает или находится внутри раздела. */
  isLinkActive: (href: string) => boolean;
}

/**
 * Кнопки мобильного меню (нижняя панель и «Прочее») из раскладки бэкенда — с учётом
 * посетителя: счётчики корзины и избранного, доступность чата и «Админки», действия форм.
 * Кнопки, которые этому посетителю не предназначены, в список не попадают.
 * Общий источник для нижней панели и бургера в шапке.
 */
export function useMobileNavEntries(): MobileNavEntries {
  const pathname = usePathname();
  const path = pathname ?? '';
  const { measurementModal, callbackModal } = useFormContext();
  const chatSupport = useChatSupportOpen();
  const { isAuthenticated, user } = useUserAuth();
  const { rolesShowAdminLinkMobile } = useSitePublicConfig();
  const isAdmin =
    !!user?.role &&
    rolesShowAdminLinkMobile.length > 0 &&
    rolesShowAdminLinkMobile.includes(user.role);
  const adminEntryPath = resolveAdminHomePathForRole(user?.role);
  const { count: cartCount } = useCart();
  const { count: compareCount } = useCompare();
  const { count: wishlistCount } = useWishlist();
  const { bottom, more, variant } = useMobileNavLayout();

  /** Кнопка раскладки → элемент меню. null — кнопку показывать не нужно. */
  const toEntry = (item: MobileNavItem): NavEntry | null => {
    const link = (href: string, count = 0): LinkEntry => ({
      kind: 'link',
      key: item.key,
      href,
      label: item.label,
      icon: item.icon,
      systemCode: item.systemCode,
      count,
    });
    const action = (onSelect: () => void): ActionEntry => ({
      kind: 'action',
      key: item.key,
      label: item.label,
      icon: null,
      systemCode: item.systemCode,
      onSelect,
    });

    if (item.kind === 'nav') {
      return link(getSafeHref(item.href, '#'));
    }

    switch (item.systemCode) {
      case 'compare':
        return link(SYSTEM_LINK_HREFS.compare, compareCount);
      case 'favorites':
        return link(SYSTEM_LINK_HREFS.favorites, wishlistCount);
      case 'cart':
        return link(SYSTEM_LINK_HREFS.cart, cartCount);
      case 'chat-support':
        return isAuthenticated && chatSupport ? action(() => chatSupport.openChat()) : null;
      case 'measurement':
        return action(() => measurementModal.open());
      case 'callback':
        return action(() => callbackModal.open());
      case 'admin':
        return isAdmin ? link(adminEntryPath) : null;
      default:
        // Служебная кнопка, которой этот фронт не знает (бэкенд новее)
        return null;
    }
  };

  const isLinkActive = useCallback(
    (href: string): boolean => href !== '#' && (path === href || path.startsWith(`${href}/`)),
    [path]
  );

  return {
    variant,
    bottom: bottom.map(toEntry).filter((entry): entry is NavEntry => !!entry),
    more: more.map(toEntry).filter((entry): entry is NavEntry => !!entry),
    isLinkActive,
  };
}
