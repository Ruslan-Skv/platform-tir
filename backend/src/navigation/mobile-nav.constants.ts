export type MobileNavItemKind = 'nav' | 'system';
export type MobileNavPlacement = 'bottom' | 'more';

/**
 * Вариант мобильного меню — где открывается блок «Прочее».
 * bottom-more — кнопкой «Прочее» в нижней панели (список раскрывается над панелью);
 * header-burger — кнопкой-бургером в шапке (список раскрывается под ней).
 */
export type MobileNavVariant = 'bottom-more' | 'header-burger';

export const DEFAULT_MOBILE_NAV_VARIANT: MobileNavVariant = 'bottom-more';

/** Значение варианта из БД или запроса: неизвестное читается как вариант по умолчанию. */
export function normalizeMobileNavVariant(value: string | null | undefined): MobileNavVariant {
  return value === 'header-burger' ? 'header-burger' : DEFAULT_MOBILE_NAV_VARIANT;
}

/** Максимум кнопок в нижней панели: больше не помещается на узком экране. */
export const MOBILE_NAV_MAX_BOTTOM_ITEMS: Record<MobileNavVariant, number> = {
  'bottom-more': 5,
  // «Прочее» в панели нет — на его месте встаёт шестая кнопка меню
  'header-burger': 6,
};

/** Лимит одного списка в запросе раскладки (защита от слишком большого payload). */
export const MOBILE_NAV_MAX_LIST_ITEMS = 100;

export interface MobileNavSystemItemDefinition {
  code: string;
  /** Стандартная подпись; иконка и действие служебной кнопки зашиты во фронтенде. */
  title: string;
  /** Где показывать кнопку, пока админ не задал размещение. */
  defaultPlacement: MobileNavPlacement;
  /** Пояснение для админки, если кнопка видна не всем посетителям. */
  note?: string;
}

/**
 * Служебные кнопки мобильного меню (не ссылки на пункты меню): корзина, избранное, замер и т.п.
 * Порядок в списке — порядок по умолчанию внутри размещения.
 */
export const MOBILE_NAV_SYSTEM_ITEMS: readonly MobileNavSystemItemDefinition[] = [
  { code: 'compare', title: 'Сравнить', defaultPlacement: 'bottom' },
  { code: 'favorites', title: 'Избранное', defaultPlacement: 'bottom' },
  { code: 'cart', title: 'Корзина', defaultPlacement: 'bottom' },
  {
    code: 'chat-support',
    title: 'Чат поддержки',
    defaultPlacement: 'more',
    note: 'Показывается авторизованным пользователям, когда чат поддержки доступен.',
  },
  { code: 'measurement', title: 'Записаться на замер', defaultPlacement: 'more' },
  { code: 'callback', title: 'Заказать обратный звонок', defaultPlacement: 'more' },
  {
    code: 'admin',
    title: 'Админка',
    defaultPlacement: 'more',
    note: 'Показывается сотрудникам, которым разрешена ссылка на админку на мобильных.',
  },
];
