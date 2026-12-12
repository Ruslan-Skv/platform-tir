import { PrismaClient } from '@prisma/client';

/**
 * Кнопки мобильного меню по умолчанию (нижняя панель и «Прочее» на телефоне).
 *
 * Дублирует бэкфилл миграции 20261212150000_mobile_nav_items: на чистой БД миграция выполняется
 * до сида, и пунктов меню ещё нет. Работает только на пустой таблице — раскладку, заданную
 * в админке (Меню навигации → Мобильное меню), не трогает.
 */

/** Эти разделы в нижней панели, остальные — в «Прочее». */
const BOTTOM_SECTION_HREFS = ['/catalog/products', '/catalog/services'];

/** Свои подпись и иконка для известных разделов; остальным — название пункта и иконка по умолчанию. */
const SECTION_DEFAULTS: Record<string, { label?: string; icon: string }> = {
  '/catalog/products': { icon: 'RectangleGroup' },
  '/catalog/services': { icon: 'Home' },
  '/blog': { label: 'Полезные статьи', icon: 'UsefulArticles' },
  '/photo': { icon: 'OurWorks' },
  '/promotions': { icon: 'Tag' },
  '/windows': { label: 'Окна', icon: 'Window' },
  '/stretch-ceilings': { label: 'Потолки', icon: 'Cube' },
  '/blinds': { label: 'Жалюзи', icon: 'ViewColumns' },
  '/furniture': { label: 'Мебель', icon: 'CubeTransparent' },
};

const SYSTEM_ITEMS: Array<{ code: string; placement: 'bottom' | 'more'; sortOrder: number }> = [
  { code: 'compare', placement: 'bottom', sortOrder: 1000 },
  { code: 'favorites', placement: 'bottom', sortOrder: 1001 },
  { code: 'cart', placement: 'bottom', sortOrder: 1002 },
  { code: 'chat-support', placement: 'more', sortOrder: 1000 },
  { code: 'measurement', placement: 'more', sortOrder: 1001 },
  { code: 'callback', placement: 'more', sortOrder: 1002 },
  { code: 'admin', placement: 'more', sortOrder: 1003 },
];

export async function seedMobileNav(prisma: PrismaClient): Promise<number> {
  if ((await prisma.mobileNavItem.count()) > 0) return 0;

  const navItems = await prisma.navigationItem.findMany({
    where: { isActive: true },
    orderBy: { sortOrder: 'asc' },
  });

  const rows = [
    ...SYSTEM_ITEMS.map((system) => ({
      id: `mobile-nav-system-${system.code}`,
      kind: 'system',
      systemCode: system.code,
      placement: system.placement,
      sortOrder: system.sortOrder,
    })),
    ...navItems.map((nav) => {
      const inBottom = BOTTOM_SECTION_HREFS.includes(nav.href);
      // Блог и «Наши работы» — первыми в «Прочее», за ними остальные разделы
      const sortOrder = inBottom
        ? nav.sortOrder
        : nav.href === '/blog'
          ? 10
          : nav.href === '/photo'
            ? 11
            : 20 + nav.sortOrder;
      return {
        id: `mobile-nav-nav-${nav.id}`,
        kind: 'nav',
        navigationItemId: nav.id,
        placement: inBottom ? 'bottom' : 'more',
        sortOrder,
        label: SECTION_DEFAULTS[nav.href]?.label ?? null,
        icon: SECTION_DEFAULTS[nav.href]?.icon ?? null,
      };
    }),
  ];

  await prisma.mobileNavItem.createMany({ data: rows });
  return rows.length;
}
