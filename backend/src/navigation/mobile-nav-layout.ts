import {
  type MobileNavItemKind,
  type MobileNavPlacement,
  MOBILE_NAV_SYSTEM_ITEMS,
  type MobileNavSystemItemDefinition,
} from './mobile-nav.constants';

/** Строка mobile_nav_items в том виде, в каком она нужна для раскладки. */
export interface MobileNavSourceRow {
  kind: string;
  navigationItemId: string | null;
  systemCode: string | null;
  placement: string;
  sortOrder: number;
  label: string | null;
  icon: string | null;
}

export interface MobileNavSourceNavItem {
  id: string;
  name: string;
  href: string;
  sortOrder: number;
  isActive: boolean;
}

/** Кнопка мобильного меню с уже выбранным названием. */
export interface ResolvedMobileNavItem {
  /** Стабильный ключ: `nav:<id пункта меню>` или `system:<код>`. */
  key: string;
  kind: MobileNavItemKind;
  placement: MobileNavPlacement;
  /** Подпись на кнопке: своя либо название пункта меню / стандартная подпись служебной. */
  label: string;
  /** Своя подпись (null = название по умолчанию); только для kind = 'nav'. */
  customLabel: string | null;
  /** Имя иконки (heroicons) или URL; null = иконка по умолчанию. Только для kind = 'nav'. */
  icon: string | null;
  navigationItemId: string | null;
  systemCode: string | null;
  /** Пункт меню, на который ведёт кнопка (kind = 'nav'). */
  nav: MobileNavSourceNavItem | null;
  /** Описание служебной кнопки (kind = 'system'). */
  system: MobileNavSystemItemDefinition | null;
}

/** Подпись: обрезаем пробелы, пустую считаем «нет своей подписи». */
export function normalizeMobileNavLabel(label: string | null | undefined): string | null {
  const trimmed = typeof label === 'string' ? label.trim() : '';
  return trimmed ? trimmed : null;
}

function toPlacement(value: string): MobileNavPlacement {
  return value === 'bottom' ? 'bottom' : 'more';
}

/**
 * Собирает кнопки мобильного меню из сохранённой раскладки и того, чего в ней нет.
 *
 * Строка таблицы задаёт размещение и порядок явно. Кнопка без строки получает размещение
 * по умолчанию: служебная — из реестра, пункт меню — «Прочее» (поэтому новая кнопка меню,
 * добавленная в шапке, на телефоне видна сразу). Кнопки без строки идут после явных.
 * Скрытые в шапке пункты меню (isActive = false) в мобильное меню не попадают.
 */
export function resolveMobileNavLayout(
  rows: MobileNavSourceRow[],
  navItems: MobileNavSourceNavItem[],
): { bottom: ResolvedMobileNavItem[]; more: ResolvedMobileNavItem[] } {
  const navById = new Map(navItems.map((nav) => [nav.id, nav]));
  const systemByCode = new Map(MOBILE_NAV_SYSTEM_ITEMS.map((system) => [system.code, system]));
  const seenNavIds = new Set<string>();
  const seenSystemCodes = new Set<string>();

  type Positioned = { item: ResolvedMobileNavItem; order: number };
  const positioned: Positioned[] = [];

  const sortedRows = rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => a.row.sortOrder - b.row.sortOrder || a.index - b.index);

  for (const { row } of sortedRows) {
    if (row.kind === 'nav') {
      const navItemId = row.navigationItemId;
      if (!navItemId || seenNavIds.has(navItemId)) continue;
      const nav = navById.get(navItemId);
      if (!nav?.isActive) continue;
      seenNavIds.add(navItemId);
      const customLabel = normalizeMobileNavLabel(row.label);
      positioned.push({
        order: row.sortOrder,
        item: {
          key: `nav:${navItemId}`,
          kind: 'nav',
          placement: toPlacement(row.placement),
          label: customLabel ?? nav.name,
          customLabel,
          icon: row.icon || null,
          navigationItemId: navItemId,
          systemCode: null,
          nav,
          system: null,
        },
      });
      continue;
    }

    if (row.kind === 'system') {
      const systemCode = row.systemCode;
      if (!systemCode || seenSystemCodes.has(systemCode)) continue;
      const system = systemByCode.get(systemCode);
      if (!system) continue;
      seenSystemCodes.add(systemCode);
      positioned.push({
        order: row.sortOrder,
        item: {
          key: `system:${systemCode}`,
          kind: 'system',
          placement: toPlacement(row.placement),
          label: system.title,
          customLabel: null,
          icon: null,
          navigationItemId: null,
          systemCode,
          nav: null,
          system,
        },
      });
    }
  }

  // Кнопки без строки идут после явных: сначала разделы меню, затем служебные.
  const defaultOrder = Number.MAX_SAFE_INTEGER;
  for (const nav of navItems) {
    if (!nav.isActive || seenNavIds.has(nav.id)) continue;
    positioned.push({
      order: defaultOrder,
      item: {
        key: `nav:${nav.id}`,
        kind: 'nav',
        placement: 'more',
        label: nav.name,
        customLabel: null,
        icon: null,
        navigationItemId: nav.id,
        systemCode: null,
        nav,
        system: null,
      },
    });
  }
  for (const system of MOBILE_NAV_SYSTEM_ITEMS) {
    if (seenSystemCodes.has(system.code)) continue;
    positioned.push({
      order: defaultOrder,
      item: {
        key: `system:${system.code}`,
        kind: 'system',
        placement: system.defaultPlacement,
        label: system.title,
        customLabel: null,
        icon: null,
        navigationItemId: null,
        systemCode: system.code,
        nav: null,
        system,
      },
    });
  }

  // Явные строки — по sortOrder, кнопки без строки — после них в порядке добавления.
  const bottom: ResolvedMobileNavItem[] = [];
  const more: ResolvedMobileNavItem[] = [];
  for (const entry of positioned.sort((a, b) => a.order - b.order)) {
    (entry.item.placement === 'bottom' ? bottom : more).push(entry.item);
  }
  return { bottom, more };
}
