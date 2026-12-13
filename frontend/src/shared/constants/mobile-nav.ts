import type { MobileNavItem, MobileNavLayout, MobileNavPlacement } from '@/shared/api/mobile-nav';

/**
 * Прокрутка (px), после которой шапка и нижнее меню телефона превращаются в «пилюли»
 * (вариант отображения floating). Порог маленький: трансформация начинается с первым
 * движением страницы, а не после целого экрана, как у липкой шапки на десктопе.
 */
export const MOBILE_PILL_SCROLL_THRESHOLD = 10;

/**
 * Зона нечувствительности (px): возврат к сплошной шапке — только наверху страницы.
 * Шапка на телефоне фиксированная и её высота не влияет на раскладку, поэтому гистерезис
 * защищает не от «мигания» раскладки (как на десктопе), а от дрожания на границе порога.
 */
export const MOBILE_PILL_SCROLL_HYSTERESIS = 10;

/** Кнопка-ссылка на раздел меню. */
function navItem(
  placement: MobileNavPlacement,
  id: string,
  label: string,
  icon: string,
  href: string
): MobileNavItem {
  return {
    key: `nav:${id}`,
    kind: 'nav',
    placement,
    label,
    icon,
    href,
    navigationItemId: null,
    systemCode: null,
  };
}

/** Служебная кнопка (иконка и действие зашиты в виджете MobileBottomNav). */
function systemItem(code: string, label: string, placement: MobileNavPlacement): MobileNavItem {
  return {
    key: `system:${code}`,
    kind: 'system',
    placement,
    label,
    icon: null,
    href: null,
    navigationItemId: null,
    systemCode: code,
  };
}

/**
 * Мобильное меню по умолчанию (нижняя панель и «Прочее»): пока раскладка не получена
 * с сервера или бэкенд недоступен. Повторяет раскладку по умолчанию на бэкенде
 * (миграция mobile_nav_items / seed-mobile-nav.ts), чтобы меню не отличалось при
 * остановленном API.
 */
export const defaultMobileNavLayout: MobileNavLayout = {
  variant: 'bottom-more',
  bottom: [
    navItem('bottom', 'catalog', 'Каталог', 'RectangleGroup', '/catalog/products'),
    navItem('bottom', 'services', 'Ремонт квартир', 'Home', '/catalog/services'),
    systemItem('compare', 'Сравнить', 'bottom'),
    systemItem('favorites', 'Избранное', 'bottom'),
    systemItem('cart', 'Корзина', 'bottom'),
  ],
  more: [
    navItem('more', 'blog', 'Полезные статьи', 'UsefulArticles', '/blog'),
    navItem('more', 'photo', 'Наши работы', 'OurWorks', '/photo'),
    systemItem('chat-support', 'Чат поддержки', 'more'),
    systemItem('measurement', 'Записаться на замер', 'more'),
    systemItem('callback', 'Заказать обратный звонок', 'more'),
    systemItem('admin', 'Админка', 'more'),
  ],
};
