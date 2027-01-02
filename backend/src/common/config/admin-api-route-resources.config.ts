/**
 * Сопоставление префиксов API с resourceId админки.
 * При совпадении: GET/HEAD → VIEW, мутации → EDIT (если нет исключения в admin-api-resource-rules).
 * Список отсортирован по длине prefix (длиннейший первым) при резолве.
 */
export const ADMIN_API_SKIPPED_PREFIXES = [
  '/api/v1/admin/access',
  '/api/v1/admin/presence',
  // Удалённая помощь: роли и владение сессией проверяет контроллер
  // (сотрудник вызывает requests/accept/decline/end без ресурсной записи)
  '/api/v1/admin/remote-help',
  // Онлайн-собрания: роли и участие в собрании проверяет контроллер/сервис
  '/api/v1/admin/meetings',
  '/api/v1/admin/work-days/my',
  '/api/v1/admin/waybills/my',
  '/api/v1/admin/installation-schedules/my',
  '/api/v1/admin/repair-schedules/my',
  '/api/v1/admin/furniture-schedules/my',
  '/api/v1/admin/measurements/my',
  // Свой профиль ЛК — не ресурс «Управление пользователями»
  '/api/v1/users/me',
  // «Моя з/п» — личные данные текущего пользователя, доступ регулирует @Roles
  '/api/v1/admin/salary/my',
] as const;

const ADMIN_API_ROUTE_RESOURCE_PREFIXES_RAW: ReadonlyArray<{
  prefix: string;
  resourceId: string;
}> = [
  // Бухгалтерия — счета (вложенные маршруты пакетов договоров)
  {
    prefix: '/api/v1/admin/contract-document-packages/payment-invoices',
    resourceId: 'admin.accounting.invoices',
  },
  // Бухгалтерия — платёжные ссылки (по счетам / договорам)
  {
    prefix: '/api/v1/admin/contract-document-payment-links',
    resourceId: 'admin.accounting.invoices',
  },
  // Бухгалтерия — поступления на расчётные счета банков
  {
    prefix: '/api/v1/admin/bank-entries',
    resourceId: 'admin.accounting.bank',
  },
  // Бухгалтерия — сверка банка с журналом ДП
  {
    prefix: '/api/v1/admin/bank-reconciliation',
    resourceId: 'admin.accounting.bank',
  },
  // Бухгалтерия — касса (свёрнные наличные из журнала ДП)
  {
    prefix: '/api/v1/admin/cash-book',
    resourceId: 'admin.accounting.cash',
  },
  // Бухгалтерия — выплаты з/п
  {
    prefix: '/api/v1/admin/salary-payouts',
    resourceId: 'admin.accounting.payouts',
  },
  // Бухгалтерия — расчёт з/п
  {
    prefix: '/api/v1/admin/salary',
    resourceId: 'admin.accounting.salary',
  },
  // Настройки каталога (справочники)
  {
    prefix: '/api/v1/admin/catalog/component-catalog-kinds',
    resourceId: 'admin.catalog.components',
  },
  {
    prefix: '/api/v1/admin/catalog/component-catalog-series',
    resourceId: 'admin.catalog.components',
  },
  {
    prefix: '/api/v1/admin/catalog/component-catalog-groups',
    resourceId: 'admin.catalog.components',
  },
  {
    prefix: '/api/v1/admin/catalog/component-catalog',
    resourceId: 'admin.catalog.components',
  },
  {
    prefix: '/api/v1/admin/catalog/coating-materials',
    resourceId: 'admin.settings.catalog-coating-materials',
  },
  {
    prefix: '/api/v1/admin/catalog/door-thicknesses',
    resourceId: 'admin.settings.catalog-door-thicknesses',
  },
  {
    prefix: '/api/v1/admin/catalog/canvas-types',
    resourceId: 'admin.settings.catalog-canvas-types',
  },
  {
    prefix: '/api/v1/admin/catalog/weatherstrips',
    resourceId: 'admin.settings.catalog-weatherstrips',
  },
  {
    prefix: '/api/v1/admin/catalog/manufacturers',
    resourceId: 'admin.settings.catalog-manufacturers',
  },
  {
    prefix: '/api/v1/admin/catalog/hub-preview',
    resourceId: 'admin.settings.catalog-hub-preview',
  },
  {
    prefix: '/api/v1/admin/catalog-filter-blocks',
    resourceId: 'admin.settings.catalog-filters',
  },
  {
    prefix: '/api/v1/admin/product-card-badges',
    resourceId: 'admin.settings.catalog-badges',
  },
  { prefix: '/api/v1/admin/catalog-block', resourceId: 'admin.settings.catalog' },
  // Каталог
  { prefix: '/api/v1/admin/catalog/products', resourceId: 'admin.catalog.products' },
  { prefix: '/api/v1/admin/catalog/suppliers', resourceId: 'admin.catalog.suppliers' },
  { prefix: '/api/v1/admin/catalog/attributes', resourceId: 'admin.catalog.attributes' },
  // Поставщики — реквизиты и ведомость расчётов (счета/оплаты)
  { prefix: '/api/v1/admin/suppliers', resourceId: 'admin.suppliers' },
  // Контент — главная
  {
    prefix: '/api/v1/admin/home/featured-products',
    resourceId: 'admin.content.featured-products',
  },
  {
    prefix: '/api/v1/admin/home/partner-products',
    resourceId: 'admin.settings.partner-products',
  },
  { prefix: '/api/v1/admin/home/contact-form', resourceId: 'admin.content.contact-form' },
  { prefix: '/api/v1/admin/home/directions', resourceId: 'admin.content.directions' },
  { prefix: '/api/v1/admin/home/advantages', resourceId: 'admin.content.advantages' },
  { prefix: '/api/v1/admin/home/services', resourceId: 'admin.content.services' },
  { prefix: '/api/v1/admin/home/hero', resourceId: 'admin.content.hero' },
  { prefix: '/api/v1/admin/home/footer', resourceId: 'admin.content.footer' },
  { prefix: '/api/v1/admin/home/sections', resourceId: 'admin.content.home' },
  { prefix: '/api/v1/admin/settings/seller-legal', resourceId: 'admin.settings.seller-legal' },
  {
    prefix: '/api/v1/admin/settings/site-disclaimer',
    resourceId: 'admin.settings.site-disclaimer',
  },
  { prefix: '/api/v1/admin/settings/site-seo', resourceId: 'admin.settings.site-seo' },
  { prefix: '/api/v1/admin/settings/public-offers', resourceId: 'admin.settings.public-offer' },
  // Договоры и оформление
  {
    prefix: '/api/v1/admin/contract-document-packages',
    resourceId: 'admin.contract-documents.repair',
  },
  // Объекты договоров — операционные данные списка «Договора», не хаб настроек оформления
  {
    prefix: '/api/v1/admin/contract-document-objects',
    resourceId: 'admin.contract-documents.repair',
  },
  // CRM
  { prefix: '/api/v1/admin/money-movements', resourceId: 'admin.crm.dp' },
  { prefix: '/api/v1/admin/measurements', resourceId: 'admin.crm.measurements' },
  { prefix: '/api/v1/admin/customers', resourceId: 'admin.crm.customers' },
  { prefix: '/api/v1/admin/crm-import', resourceId: 'admin.crm.import' },
  { prefix: '/api/v1/admin/installers', resourceId: 'admin.crm.installers' },
  // Расчётники мастеров — ведомости авансов (создают ВС/бригадиры, выплаты — супер-админ)
  {
    prefix: '/api/v1/admin/installer-advance-sheets',
    resourceId: 'admin.crm.installer-advance-sheets',
  },
  {
    prefix: '/api/v1/admin/installation-schedules',
    resourceId: 'admin.crm.installation-schedules',
  },
  {
    prefix: '/api/v1/admin/repair-schedules',
    resourceId: 'admin.crm.repair-schedules',
  },
  {
    prefix: '/api/v1/admin/furniture-schedules',
    resourceId: 'admin.crm.furniture-schedules',
  },
  {
    prefix: '/api/v1/admin/joint-objects',
    resourceId: 'admin.crm.joint-objects',
  },
  { prefix: '/api/v1/admin/waybills', resourceId: 'admin.crm.waybills' },
  { prefix: '/api/v1/admin/offices', resourceId: 'admin.crm.offices' },
  { prefix: '/api/v1/admin/tasks', resourceId: 'admin.crm.tasks' },
  { prefix: '/api/v1/admin/work-days/settings', resourceId: 'admin.settings.work-days' },
  { prefix: '/api/v1/admin/work-days/offices', resourceId: 'admin.settings.work-days' },
  { prefix: '/api/v1/admin/work-days/users', resourceId: 'admin.settings.work-days' },
  { prefix: '/api/v1/admin/work-days', resourceId: 'admin.crm.work-days' },
  // CRUD направлений — хаб CRM; shared GET вынесены в ADMIN_API_RESOURCE_SKIPS
  { prefix: '/api/v1/admin/crm-directions', resourceId: 'admin.crm' },
  { prefix: '/api/v1/admin/complex-objects', resourceId: 'admin.crm.customers' },
  // Прочие разделы админки
  { prefix: '/api/v1/admin/knowledge', resourceId: 'admin.knowledge' },
  { prefix: '/api/v1/admin/director-messages', resourceId: 'admin.forms.director' },
  { prefix: '/api/v1/admin/forms', resourceId: 'admin.forms' },
  { prefix: '/api/v1/admin/leads', resourceId: 'admin.forms' },
  { prefix: '/api/v1/admin/quiz', resourceId: 'admin.quiz' },
  { prefix: '/api/v1/admin/blog', resourceId: 'admin.content.blog' },
  { prefix: '/api/v1/admin/promotions', resourceId: 'admin.content.promotions' },
  { prefix: '/api/v1/admin/content/careers', resourceId: 'admin.content.careers' },
  { prefix: '/api/v1/admin/content/contacts', resourceId: 'admin.content.contacts' },
  { prefix: '/api/v1/admin/content/mission', resourceId: 'admin.content.mission' },
  { prefix: '/api/v1/admin/photo', resourceId: 'admin.content.photo' },
  { prefix: '/api/v1/admin/photo-template', resourceId: 'admin.content.photoTemplate' },
  { prefix: '/api/v1/admin/windows', resourceId: 'admin.content.windows' },
  { prefix: '/api/v1/admin/pages', resourceId: 'admin.content.pages' },
  { prefix: '/api/v1/admin/navigation', resourceId: 'admin.content.navigation' },
  { prefix: '/api/v1/admin/orders', resourceId: 'admin.orders' },
  { prefix: '/api/v1/admin/partners', resourceId: 'admin.partners' },
  { prefix: '/api/v1/admin/service-catalog', resourceId: 'admin.service-catalog' },
  { prefix: '/api/v1/admin/recruitment', resourceId: 'admin.recruitment' },
  { prefix: '/api/v1/admin/analytics', resourceId: 'admin.analytics' },
  { prefix: '/api/v1/admin/kanban', resourceId: 'admin.kanban' },
  { prefix: '/api/v1/admin/messenger', resourceId: 'admin.messenger' },
  { prefix: '/api/v1/admin/calendar', resourceId: 'admin.calendar' },
  { prefix: '/api/v1/admin/notifications', resourceId: 'admin.settings.notifications' },
  { prefix: '/api/v1/admin/user-cabinet', resourceId: 'admin.settings.user-cabinet' },
  { prefix: '/api/v1/admin/reviews', resourceId: 'admin.settings.reviews' },
  { prefix: '/api/v1/admin/auth-settings', resourceId: 'admin.settings.auth' },
  { prefix: '/api/v1/admin/company-profile', resourceId: 'admin.settings.company' },
  { prefix: '/api/v1/admin/instance-modules', resourceId: 'admin.settings.modules' },
  { prefix: '/api/v1/admin/dashboard', resourceId: 'admin' },
  { prefix: '/api/v1/admin/site-public', resourceId: 'admin.settings' },
  { prefix: '/api/v1/admin/site-feedback', resourceId: 'admin.settings' },
  // Маршруты вне admin/, используемые UI админки
  { prefix: '/api/v1/categories', resourceId: 'admin.catalog.categories' },
  { prefix: '/api/v1/attributes', resourceId: 'admin.catalog.attributes' },
  { prefix: '/api/v1/users', resourceId: 'admin.users' },
  { prefix: '/api/v1/products', resourceId: 'admin.catalog.products' },
  { prefix: '/api/v1/product-components', resourceId: 'admin.catalog.products' },
  { prefix: '/api/v1/support', resourceId: 'admin.support' },
  // Скриншоты админки (снимает любой админ, файлы — только через этот API)
  { prefix: '/api/v1/admin/screenshots', resourceId: 'admin.screenshots' },
];

export const ADMIN_API_ROUTE_RESOURCE_PREFIXES = [...ADMIN_API_ROUTE_RESOURCE_PREFIXES_RAW].sort(
  (a, b) => b.prefix.length - a.prefix.length,
);

const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function resolveAdminApiRouteResource(
  method: string,
  requestPath: string,
): { resourceId: string; isMutation: boolean } | null {
  const pathOnly = requestPath.split('?')[0] ?? requestPath;

  if (ADMIN_API_SKIPPED_PREFIXES.some((p) => pathOnly === p || pathOnly.startsWith(`${p}/`))) {
    return null;
  }

  for (const { prefix, resourceId } of ADMIN_API_ROUTE_RESOURCE_PREFIXES) {
    if (pathOnly === prefix || pathOnly.startsWith(`${prefix}/`)) {
      return {
        resourceId,
        isMutation: MUTATION_METHODS.has(method.toUpperCase()),
      };
    }
  }

  return null;
}
