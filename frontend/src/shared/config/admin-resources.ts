/**
 * Список ресурсов админки (синхронизирован с backend resources.config.ts).
 * resourceId — ключ в admin_resource_permissions; path — маршрут в UI админки.
 */
export interface AdminResourceItem {
  id: string;
  label: string;
  path: string;
}

export const ADMIN_RESOURCES: AdminResourceItem[] = [
  { id: 'admin', label: 'Дашборд', path: '/admin' },
  { id: 'admin.crm', label: 'CRM', path: '/admin/crm' },
  { id: 'admin.crm.measurements', label: 'Замеры', path: '/admin/measurements' },
  {
    id: 'admin.crm.measurements.my',
    label: 'Мои замеры',
    path: '/admin/measurements/my',
  },
  { id: 'admin.crm.dp', label: 'ДП', path: '/admin/dp' },
  {
    id: 'admin.crm.installer-settlements',
    label: 'Расчёт мастеров',
    path: '/admin/installer-settlements',
  },
  {
    id: 'admin.crm.installer-advance-sheets',
    label: 'Расчётники мастеров',
    path: '/admin/installer-advance-sheets',
  },
  { id: 'admin.crm.offices', label: 'Офисы', path: '/admin/crm/offices' },
  { id: 'admin.crm.installers', label: 'Мастера (монтажники)', path: '/admin/crm/installers' },
  {
    id: 'admin.crm.installation-schedules',
    label: 'График монтажей ОДПЖ',
    path: '/admin/crm/installation-schedules',
  },
  {
    id: 'admin.crm.installation-schedules.my',
    label: 'Мои монтажи',
    path: '/admin/crm/installation-schedules/my',
  },
  {
    id: 'admin.crm.repair-schedules',
    label: 'План-график ремонта',
    path: '/admin/crm/repair-schedules',
  },
  {
    id: 'admin.crm.repair-schedules.my',
    label: 'Мои ремонты',
    path: '/admin/crm/repair-schedules/my',
  },
  {
    id: 'admin.crm.odpzh-schedules',
    label: 'План-график ОДПЖ',
    path: '/admin/crm/odpzh-schedules',
  },
  {
    id: 'admin.crm.furniture-schedules',
    label: 'План-график мебели',
    path: '/admin/crm/furniture-schedules',
  },
  {
    id: 'admin.crm.furniture-schedules.my',
    label: 'Моя мебель',
    path: '/admin/crm/furniture-schedules/my',
  },
  {
    id: 'admin.crm.joint-objects',
    label: 'Совместные объекты',
    path: '/admin/crm/joint-objects',
  },
  { id: 'admin.crm.waybills', label: 'Путевой лист', path: '/admin/crm/waybills' },
  {
    id: 'admin.crm.waybills.my',
    label: 'Мой маршрут',
    path: '/admin/crm/waybills/my',
  },
  { id: 'admin.crm.customers', label: 'Заказчики', path: '/admin/customers' },
  { id: 'admin.crm.import', label: 'Импорт из Excel', path: '/admin/crm/import' },
  { id: 'admin.forms', label: 'Входящие заявки', path: '/admin/leads' },
  {
    id: 'admin.forms.director',
    label: 'Письмо директору',
    path: '/admin/director-messages',
  },
  { id: 'admin.quiz', label: 'Квизы', path: '/admin/quiz' },
  { id: 'admin.quiz.mebel', label: 'Квиз — Мебель', path: '/admin/quiz/mebel' },
  { id: 'admin.quiz.remont', label: 'Квиз — Ремонт', path: '/admin/quiz/remont' },
  { id: 'admin.support', label: 'Чат поддержки', path: '/admin/support' },
  { id: 'admin.crm.funnel', label: 'Воронка продаж', path: '/admin/crm/funnel' },
  { id: 'admin.crm.tasks', label: 'Задачи', path: '/admin/crm/tasks' },
  {
    id: 'admin.crm.my-work-day',
    label: 'Мой рабочий день',
    path: '/admin/crm/my-work-day',
  },
  { id: 'admin.crm.work-days', label: 'Журнал сотрудников', path: '/admin/crm/work-days' },
  {
    id: 'admin.contract-documents',
    label: 'Настройки — Оформление договоров',
    path: '/admin/contract-documents',
  },
  {
    id: 'admin.contract-documents.repair',
    label: 'Договора',
    path: '/admin/contract-documents/contracts',
  },
  {
    id: 'admin.contract-documents.contracts',
    label: 'Договора',
    path: '/admin/contract-documents/contracts',
  },
  {
    id: 'admin.contract-documents.requisites',
    label: 'Настройки — Оформление договоров — Исполнители',
    path: '/admin/contract-documents/requisites',
  },
  {
    id: 'admin.contract-documents.signatories',
    label: 'Настройки — Оформление договоров — Менеджеры',
    path: '/admin/contract-documents/signatories',
  },
  {
    id: 'admin.contract-documents.templates',
    label: 'Настройки — Оформление договоров — Библиотека шаблонов',
    path: '/admin/contract-documents/templates',
  },
  {
    id: 'admin.contract-documents.repair-settings',
    label: 'Настройки — Оформление договоров — Сроки договоров',
    path: '/admin/contract-documents/settings',
  },
  {
    id: 'admin.contract-documents.numbering',
    label: 'Настройки — Оформление договоров — Нумерация договоров',
    path: '/admin/contract-documents/settings/numbering',
  },
  {
    id: 'admin.contract-documents.markups',
    label: 'Настройки — Оформление договоров — Наценки договоров',
    path: '/admin/contract-documents/settings/markups',
  },
  {
    id: 'admin.contract-documents.estimates',
    label: 'Расчёты',
    path: '/admin/contract-documents/estimates',
  },
  { id: 'admin.price-lists', label: 'Прайсы', path: '/admin/price-lists' },
  {
    id: 'admin.price-lists.ceilings',
    label: 'Прайсы — Натяжные потолки',
    path: '/admin/price-lists/ceilings',
  },
  { id: 'admin.accounting', label: 'Бухгалтерия', path: '/admin/accounting/invoices' },
  {
    id: 'admin.accounting.invoices',
    label: 'Счета на оплату',
    path: '/admin/accounting/invoices',
  },
  { id: 'admin.accounting.bank', label: 'Банк', path: '/admin/accounting/bank' },
  {
    id: 'admin.accounting.cash',
    label: 'Касса (центр)',
    path: '/admin/accounting/cash',
  },
  {
    id: 'admin.accounting.payouts',
    label: 'Выплаты з/п',
    path: '/admin/accounting/payouts',
  },
  { id: 'admin.accounting.salary', label: 'Расчёт з/п', path: '/admin/accounting/salary' },
  {
    id: 'admin.accounting.salary.my',
    label: 'Моя з/п',
    path: '/admin/accounting/salary/my',
  },
  { id: 'admin.content', label: 'Контент', path: '/admin/content' },
  { id: 'admin.content.home', label: 'Главная страница', path: '/admin/content/home' },
  { id: 'admin.content.hero', label: 'Первый блок', path: '/admin/content/hero' },
  { id: 'admin.content.directions', label: 'Наши направления', path: '/admin/content/directions' },
  {
    id: 'admin.content.advantages',
    label: 'Почему выбирают нас',
    path: '/admin/content/advantages',
  },
  { id: 'admin.content.services', label: 'Комплексные решения', path: '/admin/content/services' },
  {
    id: 'admin.content.featured-products',
    label: 'Популярные товары',
    path: '/admin/content/featured-products',
  },
  {
    id: 'admin.content.contact-form',
    label: 'Контактная форма',
    path: '/admin/content/contact-form',
  },
  { id: 'admin.content.pages', label: 'Страницы', path: '/admin/content/pages' },
  { id: 'admin.content.blog', label: 'Блог', path: '/admin/content/blog' },
  { id: 'admin.content.promotions', label: 'Акции', path: '/admin/content/promotions' },
  { id: 'admin.content.careers', label: 'Вакансии', path: '/admin/content/careers' },
  { id: 'admin.content.contacts', label: 'Контакты', path: '/admin/content/contacts' },
  { id: 'admin.content.mission', label: 'Миссия компании', path: '/admin/content/mission' },
  { id: 'admin.content.photo', label: 'Наши работы', path: '/admin/content/photo' },
  {
    id: 'admin.content.photoTemplate',
    label: 'Фотошоп',
    path: '/admin/content/photo-template',
  },
  {
    id: 'admin.content.service-catalog',
    label: 'Ремонт квартир',
    path: '/admin/content/service-catalog',
  },
  { id: 'admin.content.windows', label: 'Окна', path: '/admin/content/windows' },
  {
    id: 'admin.content.stretch-ceilings',
    label: 'Натяжные потолки',
    path: '/admin/content/stretch-ceilings',
  },
  { id: 'admin.content.blinds', label: 'Жалюзи', path: '/admin/content/blinds' },
  { id: 'admin.content.furniture', label: 'Мебель', path: '/admin/content/furniture' },
  { id: 'admin.content.comments', label: 'Комментарии', path: '/admin/content/comments' },
  { id: 'admin.content.navigation', label: 'Меню навигации', path: '/admin/content/navigation' },
  { id: 'admin.content.footer', label: 'Футер', path: '/admin/content/footer' },
  { id: 'admin.catalog', label: 'Каталог', path: '/admin/catalog' },
  { id: 'admin.catalog.products', label: 'Товары', path: '/admin/catalog/products' },
  { id: 'admin.catalog.categories', label: 'Категории', path: '/admin/catalog/categories' },
  { id: 'admin.catalog.attributes', label: 'Характеристики', path: '/admin/catalog/attributes' },
  {
    id: 'admin.catalog.components',
    label: 'Комплектующие',
    path: '/admin/catalog/components',
  },
  { id: 'admin.service-catalog', label: 'Ремонт квартир', path: '/admin/service-catalog' },
  {
    id: 'admin.service-catalog.items',
    label: 'Ремонт квартир — Виды работ',
    path: '/admin/service-catalog/items',
  },
  { id: 'admin.partners', label: 'Партнёры', path: '/admin/partners' },
  {
    id: 'admin.suppliers',
    label: 'Расчёты с поставщиками',
    path: '/admin/suppliers',
  },
  {
    id: 'admin.catalog.suppliers',
    label: 'Прайс-листы поставщиков',
    path: '/admin/catalog/suppliers',
  },
  { id: 'admin.orders', label: 'Заказы', path: '/admin/orders' },
  {
    id: 'admin.orders.checkout-info',
    label: 'Порядок оформления',
    path: '/admin/orders/checkout-info',
  },
  { id: 'admin.orders.shipping', label: 'Доставка', path: '/admin/orders/shipping' },
  { id: 'admin.orders.payments', label: 'Оплаты', path: '/admin/orders/payments' },
  { id: 'admin.knowledge', label: 'Территория знаний', path: '/admin/knowledge' },
  {
    id: 'admin.knowledge.tests',
    label: 'Территория знаний — итоговые тесты',
    path: '/admin/knowledge/tests',
  },
  { id: 'admin.recruitment', label: 'Подбор менеджеров', path: '/admin/recruitment' },
  {
    id: 'admin.recruitment.analytics',
    label: 'Подбор — Аналитика',
    path: '/admin/recruitment/analytics',
  },
  { id: 'admin.analytics', label: 'Аналитика', path: '/admin/analytics' },
  { id: 'admin.analytics.sales', label: 'Обзор продаж', path: '/admin/analytics/sales' },
  {
    id: 'admin.analytics.financial',
    label: 'Финансовые отчеты',
    path: '/admin/analytics/financial',
  },
  { id: 'admin.analytics.managers', label: 'KPI менеджеров', path: '/admin/analytics/managers' },
  { id: 'admin.analytics.marketing', label: 'Маркетинг', path: '/admin/analytics/marketing' },
  {
    id: 'admin.advertising-strategy',
    label: 'Рекламная стратегия',
    path: '/admin/advertising-strategy',
  },
  {
    id: 'admin.advertising-strategy.channels',
    label: 'Каналы продвижения',
    path: '/admin/advertising-strategy/channels',
  },
  {
    id: 'admin.advertising-strategy.metrics',
    label: 'Статистика каналов',
    path: '/admin/advertising-strategy/metrics',
  },
  { id: 'admin.kanban', label: 'Канбан-доска', path: '/admin/kanban' },
  { id: 'admin.messenger', label: 'Мессенджер', path: '/admin/messenger' },
  { id: 'admin.remote-help', label: 'Удалённая помощь', path: '/admin/remote-help' },
  { id: 'admin.meetings', label: 'Онлайн-собрания', path: '/admin/meetings' },
  { id: 'admin.screenshots', label: 'Скриншоты', path: '/admin/screenshots' },
  { id: 'admin.calendar', label: 'Календарь', path: '/admin/calendar' },
  { id: 'admin.settings', label: 'Настройки', path: '/admin/settings' },
  {
    id: 'admin.settings.appearance',
    label: 'Внешний вид админки',
    path: '/admin/settings/appearance',
  },
  {
    id: 'admin.settings.logo',
    label: 'Настройка логотипа админки',
    path: '/admin/settings/logo',
  },
  {
    id: 'admin.settings.product-templates',
    label: 'Шаблоны товаров',
    path: '/admin/settings/product-templates',
  },
  {
    id: 'admin.settings.partner-products',
    label: 'Товары партнёра',
    path: '/admin/settings/partner-products',
  },
  { id: 'admin.settings.reviews', label: 'Отзывы и оценки', path: '/admin/settings/reviews' },
  {
    id: 'admin.settings.catalog',
    label: 'Каталог',
    path: '/admin/settings/catalog',
  },
  {
    id: 'admin.settings.catalog-badges',
    label: 'Бэйджи карточек',
    path: '/admin/settings/catalog/product-badges',
  },
  {
    id: 'admin.settings.catalog-filters',
    label: 'Блок фильтров',
    path: '/admin/settings/catalog-filters',
  },
  {
    id: 'admin.settings.catalog-hub-preview',
    label: 'Превью каталога',
    path: '/admin/settings/catalog-hub-preview',
  },
  {
    id: 'admin.settings.catalog-dropdown-lists',
    label: 'Выпадающие списки',
    path: '/admin/settings/dropdown-lists',
  },
  {
    id: 'admin.settings.catalog-manufacturers',
    label: 'Производители',
    path: '/admin/settings/catalog/manufacturers',
  },
  {
    id: 'admin.settings.catalog-coating-materials',
    label: 'Материалы покрытия',
    path: '/admin/settings/catalog/coating-materials',
  },
  {
    id: 'admin.settings.catalog-canvas-types',
    label: 'Типы полотна',
    path: '/admin/settings/catalog/canvas-types',
  },
  {
    id: 'admin.settings.catalog-door-thicknesses',
    label: 'Толщина двери',
    path: '/admin/settings/catalog/door-thicknesses',
  },
  {
    id: 'admin.settings.catalog-weatherstrips',
    label: 'Уплотнители',
    path: '/admin/settings/catalog/weatherstrips',
  },
  {
    id: 'admin.settings.user-cabinet',
    label: 'Личный кабинет',
    path: '/admin/settings/user-cabinet',
  },
  {
    id: 'admin.settings.notifications',
    label: 'Уведомления в админке',
    path: '/admin/settings/notifications',
  },
  {
    id: 'admin.settings.my-notifications',
    label: 'Мои уведомления',
    path: '/admin/settings/my-notifications',
  },
  {
    id: 'admin.settings.notification-channels',
    label: 'Каналы уведомлений о заявках',
    path: '/admin/settings/notification-channels',
  },
  {
    id: 'admin.settings.checkout',
    label: 'Оформление заказов',
    path: '/admin/settings/checkout',
  },
  {
    id: 'admin.settings.seller-legal',
    label: 'Информация о продавце',
    path: '/admin/settings/seller-legal',
  },
  {
    id: 'admin.settings.site-disclaimer',
    label: 'Информация на сайте (не оферта)',
    path: '/admin/settings/site-disclaimer',
  },
  {
    id: 'admin.settings.site-seo',
    label: 'SEO главной страницы',
    path: '/admin/settings/site-seo',
  },
  {
    id: 'admin.settings.public-offer',
    label: 'Публичные оферты',
    path: '/admin/settings/public-offers',
  },
  {
    id: 'admin.settings.delivery',
    label: 'Доставка',
    path: '/admin/settings/delivery',
  },
  {
    id: 'admin.settings.admin-link',
    label: 'Кнопка «Админка» на сайте',
    path: '/admin/settings/admin-link',
  },
  {
    id: 'admin.settings.public-header',
    label: 'Шапка публичного сайта',
    path: '/admin/settings/public-header',
  },
  {
    id: 'admin.settings.site-decorations',
    label: 'Украшения сайта',
    path: '/admin/settings/site-decorations',
  },
  {
    id: 'admin.settings.quote-form',
    label: 'Рассчитать стоимость (виды работ)',
    path: '/admin/settings/quote-form',
  },
  {
    id: 'admin.settings.measurement-form',
    label: 'Запись на замер (товары)',
    path: '/admin/settings/measurement-form',
  },
  {
    id: 'admin.settings.pwa',
    label: 'PWA и обновления',
    path: '/admin/settings/pwa',
  },
  { id: 'admin.settings.roles', label: 'Роли', path: '/admin/settings/roles' },
  {
    id: 'admin.settings.work-days',
    label: 'Учёт рабочего времени',
    path: '/admin/settings/work-days',
  },
  {
    id: 'admin.settings.auth',
    label: 'Авторизация и безопасность',
    path: '/admin/settings/auth',
  },
  {
    id: 'admin.settings.company',
    label: 'Компания и бренд',
    path: '/admin/settings/company',
  },
  {
    id: 'admin.settings.modules',
    label: 'Модули экземпляра',
    path: '/admin/settings/modules',
  },
  { id: 'admin.users', label: 'Управление пользователями', path: '/admin/users' },
];

const ROUTES_BY_PATH_LENGTH = [...ADMIN_RESOURCES].sort((a, b) => b.path.length - a.path.length);

const LABEL_BY_ID = new Map(ADMIN_RESOURCES.map((r) => [r.id, r.label]));

/** Определяет resourceId по URL страницы админки (самый длинный совпадающий path). */
export function resolveAdminResourceIdByPathname(pathname: string): string | null {
  if (!pathname.startsWith('/admin') || pathname === '/admin/login') return null;

  for (const resource of ROUTES_BY_PATH_LENGTH) {
    if (pathname === resource.path || pathname.startsWith(`${resource.path}/`)) {
      return resource.id;
    }
  }

  return pathname === '/admin' ? 'admin' : null;
}

export function getAdminResourceLabel(resourceId: string): string {
  const known = LABEL_BY_ID.get(resourceId);
  if (known) return known;

  if (resourceId.startsWith('admin.knowledge.category.')) {
    return 'Территория знаний — категория';
  }

  if (resourceId === 'admin.knowledge.tests') {
    return 'Территория знаний — итоговые тесты';
  }

  if (resourceId.startsWith('admin.knowledge.category-tests.')) {
    return 'Территория знаний — тесты категории';
  }

  return resourceId;
}

/** Страница создания/редактирования — нужен уровень EDIT. */
export function isAdminEditRoute(pathname: string): boolean {
  if (/\/(new|create)(\/|$)/.test(pathname) || /\/edit(\/|$)/.test(pathname)) {
    return true;
  }

  if (pathname === '/admin/measurements') return false;
  if (/^\/admin\/measurements\/[^/]+$/.test(pathname)) return true;

  if (pathname === '/admin/recruitment/blank') return false;
  if (pathname.startsWith('/admin/recruitment/analytics')) return false;
  if (pathname === '/admin/recruitment') return false;
  if (/^\/admin\/recruitment\/[^/]+$/.test(pathname)) return true;

  if (pathname === '/admin/orders') return false;
  if (/^\/admin\/orders\/service-orders\/[^/]+$/.test(pathname)) return true;
  if (/^\/admin\/orders\/[^/]+$/.test(pathname)) return true;

  if (/^\/admin\/contract-documents\/contracts\/[^/]+$/.test(pathname)) return true;
  if (/^\/admin\/contract-documents\/repair\/[^/]+$/.test(pathname)) return true;
  if (/^\/admin\/contract-documents\/estimates\/[^/]+$/.test(pathname)) return true;

  if (/^\/admin\/catalog\/categories\/[^/]+\/attributes$/.test(pathname)) return true;
  if (/^\/admin\/partners\/[^/]+$/.test(pathname) && pathname !== '/admin/partners') return true;

  if (
    /^\/admin\/catalog\/categories\/[^/]+$/.test(pathname) &&
    pathname !== '/admin/catalog/categories'
  ) {
    return true;
  }

  return false;
}

/** Стартовая страница админки по доступным разделам (без дашборда, если он закрыт). */
export function resolveAdminHomePath(
  hasAccess: (resourceId: string | undefined) => boolean
): string {
  if (hasAccess('admin')) {
    return '/admin';
  }

  const seenPaths = new Set<string>();
  for (const resource of ADMIN_RESOURCES) {
    if (resource.id.startsWith('admin.knowledge.category.')) continue;
    if (resource.id.startsWith('admin.knowledge.category-tests.')) continue;
    if (seenPaths.has(resource.path)) continue;
    if (!hasAccess(resource.id)) continue;
    seenPaths.add(resource.path);
    return resource.path;
  }

  return '/admin/knowledge';
}

/** Стартовая страница сразу после входа (до загрузки списка доступов). */
export function resolveAdminHomePathForRole(role: string | undefined): string {
  if (role === 'TRAINEE') {
    return '/admin/knowledge';
  }
  return '/admin';
}

/** Куда вернуть пользователя с edit-маршрута при режиме «только просмотр». */
export function adminEditRouteRedirectTarget(pathname: string): string | null {
  if (pathname.endsWith('/new') || pathname.endsWith('/create')) {
    return pathname.replace(/\/(new|create)$/, '');
  }

  const idEditMatch = pathname.match(/^(.+)\/[^/]+\/edit$/);
  if (idEditMatch) return idEditMatch[1];

  const editMatch = pathname.match(/^(.+)\/edit$/);
  if (editMatch) return editMatch[1];

  if (/^\/admin\/measurements\/[^/]+$/.test(pathname)) return '/admin/measurements';
  if (/^\/admin\/recruitment\/[^/]+$/.test(pathname)) return '/admin/recruitment';
  if (/^\/admin\/orders\/service-orders\/[^/]+$/.test(pathname))
    return '/admin/orders/service-orders';
  if (/^\/admin\/orders\/[^/]+$/.test(pathname)) return '/admin/orders';
  if (/^\/admin\/suppliers\/[^/]+$/.test(pathname)) return '/admin/suppliers';
  if (/^\/admin\/contract-documents\/contracts\/[^/]+$/.test(pathname)) {
    return '/admin/contract-documents/contracts';
  }
  if (/^\/admin\/contract-documents\/repair\/[^/]+$/.test(pathname)) {
    return '/admin/contract-documents/contracts';
  }
  if (/^\/admin\/contract-documents\/estimates\/[^/]+$/.test(pathname)) {
    return '/admin/contract-documents/estimates';
  }
  if (/^\/admin\/catalog\/categories\/[^/]+\/attributes$/.test(pathname)) {
    return '/admin/catalog/categories';
  }
  if (/^\/admin\/catalog\/suppliers\/[^/]+\/(edit|price-lists)$/.test(pathname)) {
    return '/admin/suppliers';
  }
  if (/^\/admin\/partners\/[^/]+$/.test(pathname)) return '/admin/partners';
  if (/^\/admin\/catalog\/categories\/[^/]+$/.test(pathname)) return '/admin/catalog/categories';

  return null;
}
