import {
  CalendarDaysIcon,
  ChatBubbleLeftRightIcon,
  Cog6ToothIcon,
  CubeTransparentIcon,
  HeartIcon,
  MoonIcon,
  PhoneIcon,
  RectangleGroupIcon,
  ShoppingCartIcon,
  Squares2X2Icon,
  TableCellsIcon,
  TagIcon,
} from '@heroicons/react/24/outline';

import React from 'react';

import { serviceCatalogIconMap } from '@/shared/lib/serviceCatalogIcons';

type IconProps = { className?: string };

/** Иконка раздела «Полезные статьи» для мобильной навигации */
export function UsefulArticlesNavIcon({ className }: IconProps): React.ReactElement {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M6 3h9a2 2 0 0 1 2 2v14l-4-2-4 2-4-2-4 2V5a2 2 0 0 1 2-2z" />
      <path d="M8 8h7M8 12h7M8 16h4" />
    </svg>
  );
}

/** Иконка раздела «Наши работы» для мобильной навигации */
export function OurWorksNavIcon({ className }: IconProps): React.ReactElement {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <rect x="3" y="5" width="14" height="14" rx="2" />
      <path d="M21 9v12a1 1 0 0 1-1 1H9" />
      <circle cx="8" cy="10" r="1.25" />
      <path d="m7 16 2.5-2.5 2 2L16 11" />
    </svg>
  );
}

/**
 * Иконки навигации: каталог услуг + доп. ключи только для меню.
 * Последние три ключа — для кнопок-ссылок мобильного меню (ключ сохраняется
 * в mobile_nav_items.icon и выбирается в админке).
 */
export const navigationIconMap: Record<string, React.ComponentType<IconProps>> = {
  ...serviceCatalogIconMap,
  TableCells: TableCellsIcon,
  Moon: MoonIcon,
  CubeTransparent: CubeTransparentIcon,
  Tag: TagIcon,
  RectangleGroup: RectangleGroupIcon,
  UsefulArticles: UsefulArticlesNavIcon,
  OurWorks: OurWorksNavIcon,
};

/** Ключи иконок для выбора иконки кнопки-ссылки мобильного меню в админке. */
export const MOBILE_NAV_ICON_KEYS: string[] = Object.keys(navigationIconMap);

/**
 * Иконки служебных кнопок мобильного меню: код кнопки → иконка.
 * Состав кнопок — в реестре бэкенда (MOBILE_NAV_SYSTEM_ITEMS).
 */
export const mobileNavSystemIconMap: Record<string, React.ComponentType<IconProps>> = {
  compare: Squares2X2Icon,
  favorites: HeartIcon,
  cart: ShoppingCartIcon,
  'chat-support': ChatBubbleLeftRightIcon,
  measurement: CalendarDaysIcon,
  callback: PhoneIcon,
  admin: Cog6ToothIcon,
};

/**
 * Рендер иконки навигации: URL картинки, путь, либо ключ из {@link navigationIconMap}.
 */
export function renderNavigationIcon(
  iconName: string | null | undefined,
  className: string
): React.ReactNode {
  if (!iconName) {
    return null;
  }

  if (iconName.startsWith('/') || iconName.startsWith('http')) {
    return (
      <img
        src={iconName}
        alt=""
        className={className}
        onError={(e) => {
          const target = e.target as HTMLImageElement;
          target.style.display = 'none';
        }}
      />
    );
  }

  const IconComponent = navigationIconMap[iconName];
  if (IconComponent) {
    return <IconComponent className={className} />;
  }

  return null;
}

function NavIconImage({
  src,
  className,
  FallbackIcon,
}: IconProps & { src: string; FallbackIcon: React.ComponentType<IconProps> }): React.ReactElement {
  const [failed, setFailed] = React.useState(false);
  if (failed) return <FallbackIcon className={className} />;
  return <img src={src} alt="" className={className} onError={() => setFailed(true)} />;
}

/**
 * Рендер иконки кнопки-ссылки мобильного меню: URL картинки либо ключ из {@link navigationIconMap}.
 * Если иконка не задана, ключ неизвестен или картинка не загрузилась — запасная иконка,
 * чтобы кнопка не осталась без значка.
 */
export function renderMobileNavIcon(
  iconName: string | null | undefined,
  className: string,
  FallbackIcon: React.ComponentType<IconProps>
): React.ReactElement {
  if (iconName && (iconName.startsWith('/') || iconName.startsWith('http'))) {
    return <NavIconImage src={iconName} className={className} FallbackIcon={FallbackIcon} />;
  }
  const IconComponent = iconName ? navigationIconMap[iconName] : undefined;
  const Icon = IconComponent ?? FallbackIcon;
  return <Icon className={className} />;
}

/** Рендер иконки служебной кнопки мобильного меню; null — код кнопки фронту неизвестен. */
export function renderMobileNavSystemIcon(
  systemCode: string | null | undefined,
  className: string
): React.ReactElement | null {
  const Icon = systemCode ? mobileNavSystemIconMap[systemCode] : undefined;
  return Icon ? <Icon className={className} /> : null;
}
