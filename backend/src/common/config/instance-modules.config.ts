/**
 * Реестр модулей экземпляра: что компания может выключить, если ей это не нужно.
 *
 * Направление (direction) — раздел публичного сайта со своим контентом в админке;
 * инструмент (tool) — раздел только админки. При отключении:
 *  — ресурсы админки модуля пропадают из сайдбара у всех ролей, а API этих разделов отвечает 403
 *    (супер-администратор API не ограничен — иначе модуль было бы не включить обратно);
 *  — публичные пути отдают 404, ссылки на них скрываются из меню.
 *
 * По умолчанию всё включено; список изменяется только кодом.
 */
export type InstanceModuleGroup = 'direction' | 'tool';

export interface InstanceModuleDefinition {
  code: string;
  label: string;
  description: string;
  group: InstanceModuleGroup;
  /** Ресурсы админки (id или префикс «id.») */
  resourceIds: readonly string[];
  /** Публичные пути (точный путь или префикс «path/») */
  publicPaths: readonly string[];
}

const direction = (
  code: string,
  label: string,
  publicPaths: readonly string[],
  resourceIds: readonly string[],
  description: string,
): InstanceModuleDefinition => ({
  code,
  label,
  description,
  group: 'direction',
  resourceIds,
  publicPaths,
});

const tool = (
  code: string,
  label: string,
  resourceIds: readonly string[],
  description: string,
): InstanceModuleDefinition => ({
  code,
  label,
  description,
  group: 'tool',
  resourceIds,
  publicPaths: [],
});

export const INSTANCE_MODULES: readonly InstanceModuleDefinition[] = [
  direction(
    'blinds',
    'Жалюзи',
    ['/blinds'],
    ['admin.content.blinds'],
    'Страница «Жалюзи» на сайте и её контент.',
  ),
  direction(
    'stretch-ceilings',
    'Натяжные потолки',
    ['/stretch-ceilings'],
    ['admin.content.stretch-ceilings', 'admin.price-lists.ceilings'],
    'Страница «Натяжные потолки», её контент и прайс потолков.',
  ),
  direction(
    'windows',
    'Окна',
    ['/windows'],
    ['admin.content.windows'],
    'Страница «Окна» на сайте и её контент.',
  ),
  direction(
    'furniture',
    'Мебель',
    ['/furniture'],
    ['admin.content.furniture', 'admin.crm.furniture-schedules'],
    'Страница «Мебель», её контент и план-график мебели.',
  ),
  direction(
    'repair',
    'Ремонт квартир',
    ['/catalog/services'],
    ['admin.service-catalog', 'admin.content.service-catalog'],
    'Каталог видов работ с ценами и их прайс.',
  ),
  direction('blog', 'Блог', ['/blog'], ['admin.content.blog'], 'Записи блога и лента на сайте.'),
  direction(
    'photo',
    'Наши работы',
    ['/photo'],
    ['admin.content.photo', 'admin.content.photoTemplate'],
    'Фотоработы на сайте, библиотека фото-шаблонов.',
  ),
  direction(
    'promotions',
    'Акции',
    ['/promotions'],
    ['admin.content.promotions'],
    'Акции и страница «Акции».',
  ),
  direction(
    'careers',
    'Вакансии',
    ['/careers'],
    ['admin.content.careers'],
    'Вакансии и страница «Вакансии».',
  ),
  direction(
    'mission',
    'Миссия компании',
    ['/mission'],
    ['admin.content.mission'],
    'Страница «Миссия компании».',
  ),

  tool(
    'quiz',
    'Квизы',
    ['admin.quiz'],
    'Квизы «Мебель на заказ» и «Ремонт и отделка» на отдельных доменах.',
  ),
  tool(
    'contract-documents',
    'Оформление договоров',
    ['admin.contract-documents'],
    'Шаблоны, пакеты документов и подписание.',
  ),
  tool('accounting', 'Бухгалтерия', ['admin.accounting'], 'Счета, акты и банковские выписки.'),
  tool(
    'partners',
    'Партнёры и поставщики',
    ['admin.partners', 'admin.suppliers'],
    'Партнёрская программа и расчёты с поставщиками.',
  ),
  tool(
    'knowledge',
    'Территория знаний',
    ['admin.knowledge'],
    'Обучающие курсы и тесты сотрудников.',
  ),
  tool('recruitment', 'Подбор менеджеров', ['admin.recruitment'], 'Воронка найма менеджеров.'),
  tool(
    'advertising-strategy',
    'Рекламная стратегия',
    ['admin.advertising-strategy'],
    'Планы и заметки по рекламе.',
  ),
  tool('kanban', 'Канбан-доска', ['admin.kanban'], 'Доска задач.'),
  tool('messenger', 'Мессенджер', ['admin.messenger'], 'Внутренний чат.'),
  tool('meetings', 'Онлайн-собрания', ['admin.meetings'], 'Собрания с сотрудниками.'),
  tool('screenshots', 'Скриншоты', ['admin.screenshots'], 'Скриншоты для отчётов.'),
  tool(
    'remote-help',
    'Удалённая помощь',
    ['admin.remote-help'],
    'Удалённое подключение к компьютеру сотрудника.',
  ),
  tool('calendar', 'Календарь', ['admin.calendar'], 'Общий календарь событий.'),
  tool('analytics', 'Аналитика', ['admin.analytics'], 'Отчёты по продажам и заявкам.'),
  tool('price-lists', 'Прайсы', ['admin.price-lists'], 'Прайсы по направлениям.'),
];

export const INSTANCE_MODULE_CODES: readonly string[] = INSTANCE_MODULES.map((m) => m.code);

export function getInstanceModule(code: string): InstanceModuleDefinition | undefined {
  return INSTANCE_MODULES.find((m) => m.code === code);
}

/** Ресурс принадлежит модулю, если его id равен одному из resourceIds или начинается с «id.». */
export function isResourceOfModule(resourceId: string, module: InstanceModuleDefinition): boolean {
  return module.resourceIds.some((id) => resourceId === id || resourceId.startsWith(`${id}.`));
}

/** Путь (без query, якоря и слеша в конце) совпадает с одним из путей или лежит внутри «path/…». */
export function isPathInPublicPaths(pathname: string, publicPaths: Iterable<string>): boolean {
  const normalized = (pathname.split(/[?#]/)[0] ?? pathname).replace(/\/+$/, '');
  for (const publicPath of publicPaths) {
    if (normalized === publicPath || normalized.startsWith(`${publicPath}/`)) return true;
  }
  return false;
}

/** Путь принадлежит модулю: точное совпадение или вложенная страница «path/…». */
export function isPublicPathOfModule(pathname: string, module: InstanceModuleDefinition): boolean {
  return isPathInPublicPaths(pathname, module.publicPaths);
}

export interface EffectiveInstanceModules {
  /** Коды отключённых модулей */
  disabled: string[];
  /** Ресурсы админки, скрытые выключенными модулями (для сайдбара и проверки доступа) */
  disabledResourceIds: string[];
  /** Публичные пути выключенных модулей */
  disabledPublicPaths: string[];
}

/** Сводка по набору отключённых кодов; неизвестные коды игнорируются. */
export function buildEffectiveInstanceModules(
  disabledCodes: Iterable<string>,
): EffectiveInstanceModules {
  const disabled = new Set<string>();
  const disabledResourceIds = new Set<string>();
  const disabledPublicPaths = new Set<string>();
  for (const code of disabledCodes) {
    const module = getInstanceModule(code);
    if (!module) continue;
    disabled.add(code);
    for (const id of module.resourceIds) disabledResourceIds.add(id);
    for (const p of module.publicPaths) disabledPublicPaths.add(p);
  }
  return {
    disabled: [...disabled].sort(),
    disabledResourceIds: [...disabledResourceIds],
    disabledPublicPaths: [...disabledPublicPaths],
  };
}
