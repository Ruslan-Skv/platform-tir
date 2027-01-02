/**
 * Системный сид нового экземпляра — для запуска ВНУТРИ прод-контейнера backend (нет ts-node):
 *
 *   docker compose exec backend node prisma/seed-system.cjs
 *
 * Создаёт только то, что нужно продукту для работы: настройки уведомлений и отзывов, справочник
 * бейджей карточки товара, кнопки мобильного меню, библиотеку шаблонов документов и два квиза.
 * Без пользователей и демо-данных; разрешён в production и повторно (существующее не трогает).
 *
 * Порядок для нового экземпляра: prisma migrate deploy → seed-system.cjs → create-super-admin.cjs →
 * войти супер-администратором и пройти мастер первого входа (/admin/settings/company/setup).
 *
 * Тот же код использует демо-сид prisma/seed.ts (через prisma/seed-system-lib.ts).
 */
const { Prisma } = require('@prisma/client');
const {
  CONTRACT_TEMPLATE_KINDS,
  seedContractTemplatePresets,
} = require('./contract-template-presets.core.cjs');

const SYSTEM_MOBILE_NAV_ITEMS = [
  { code: 'compare', placement: 'bottom', sortOrder: 1000 },
  { code: 'favorites', placement: 'bottom', sortOrder: 1001 },
  { code: 'cart', placement: 'bottom', sortOrder: 1002 },
  { code: 'chat-support', placement: 'more', sortOrder: 1000 },
  { code: 'measurement', placement: 'more', sortOrder: 1001 },
  { code: 'callback', placement: 'more', sortOrder: 1002 },
  { code: 'admin', placement: 'more', sortOrder: 1003 },
];

/** Эти разделы в нижней панели телефона, остальные — в «Прочее»; подпись и иконка — для известных путей. */
const MOBILE_NAV_SECTION_DEFAULTS = {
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

/** Квизы: поля лендинга и шаги — снимки из prisma/seed-data (npm run seed:export-quiz). */
const QUIZZES = [
  {
    slug: 'mebel',
    domainKey: 'mebelDomain',
    landing: {
      direction: 'furniture',
      title: 'Мебель на заказ',
      headline: 'Рассчитайте стоимость мебели на заказ',
      subheadline:
        'Составляем смету · разрабатываем дизайн · изготавливаем · доставляем · собираем',
      successText:
        'Дизайнер уже приступил к расчёту стоимости. Мы перезвоним в течение 1 часа для уточнения деталей.',
    },
    stepsFile: 'quiz-mebel-steps.seed.json',
  },
  {
    slug: 'remont',
    domainKey: 'remontDomain',
    landing: {
      direction: 'multi',
      title: 'Ремонт и отделка',
      headline: 'Рассчитайте стоимость ремонта и отделки',
      subheadline: 'Ремонт квартир · окна · двери · натяжные потолки · жалюзи · мебель на заказ',
      successText:
        'Менеджер уже приступил к расчёту стоимости. Мы перезвоним в течение 1 часа для уточнения деталей.',
    },
    stepsFile: 'quiz-remont-steps.seed.json',
  },
];

/** Снимки сида: шаги и тема квизов — seed-data/, справочник бейджей — data/. */
function readSeedJson(dir, name) {
  return require(`./${dir}/${name}`);
}

async function ensureAdminNotificationsBlock(prisma) {
  const existing = await prisma.adminNotificationsBlock.findFirst({ where: { role: null } });
  if (existing) return;
  await prisma.adminNotificationsBlock.create({
    data: {
      role: null,
      soundEnabled: true,
      soundVolume: 70,
      soundType: 'beep',
      desktopNotifications: false,
      checkIntervalSeconds: 60,
      notifyOnReviews: true,
      notifyOnOrders: true,
      notifyOnSupportChat: true,
      notifyOnMeasurementForm: true,
      notifyOnCallbackForm: true,
    },
  });
}

async function ensureReviewsBlock(prisma) {
  await prisma.reviewsBlock.upsert({
    where: { id: 'main' },
    update: {},
    create: {
      id: 'main',
      enabled: true,
      showOnCards: true,
      requirePurchase: false,
      allowGuestReviews: true,
      requireModeration: true,
    },
  });
}

/** Справочник бейджей карточки товара (тот же JSON, что и seed-product-card-badges). */
async function seedProductCardBadges(prisma) {
  const rows = readSeedJson('data', 'product-card-badge-definitions.json');
  for (const row of rows) {
    await prisma.productCardBadgeDefinition.upsert({
      where: { key: row.key },
      create: { key: row.key, label: row.label, sortOrder: row.sortOrder },
      update: {},
    });
  }
}

/** Кнопки мобильного меню: системные + разделы навигации; только для пустой таблицы. */
async function seedMobileNav(prisma) {
  if ((await prisma.mobileNavItem.count()) > 0) return 0;

  const navItems = await prisma.navigationItem.findMany({
    where: { isActive: true },
    orderBy: { sortOrder: 'asc' },
  });
  const bottomHrefs = Object.keys(MOBILE_NAV_SECTION_DEFAULTS).slice(0, 2);
  const rows = [
    ...SYSTEM_MOBILE_NAV_ITEMS.map((system) => ({
      id: `mobile-nav-system-${system.code}`,
      kind: 'system',
      systemCode: system.code,
      placement: system.placement,
      sortOrder: system.sortOrder,
    })),
    ...navItems.map((nav) => {
      const inBottom = bottomHrefs.includes(nav.href);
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
        label: MOBILE_NAV_SECTION_DEFAULTS[nav.href]?.label ?? null,
        icon: MOBILE_NAV_SECTION_DEFAULTS[nav.href]?.icon ?? null,
      };
    }),
  ];
  await prisma.mobileNavItem.createMany({ data: rows });
  return rows.length;
}

function quizStepCreateInput(steps) {
  return steps.map((step) => ({
    key: step.key,
    sortOrder: step.sortOrder,
    type: step.type,
    title: step.title,
    subtitle: step.subtitle ?? null,
    placeholder: step.placeholder ?? null,
    required: step.required,
    options: step.options ? step.options : Prisma.JsonNull,
    showWhen: step.showWhen ? step.showWhen : Prisma.JsonNull,
  }));
}

/**
 * Квизы — только для экземпляра без квизов (новый экземпляр). Квизы работающей компании
 * (шаги, тексты, домены, уведомления) системный сид никогда не меняет: он докладывает
 * недостающее, существующее не трогает.
 */
async function seedQuizzes(prisma, options) {
  if ((await prisma.quizLanding.count()) > 0) {
    console.log('⏭️  Quizzes: уже есть — не трогаем');
    return;
  }
  const defaults = readSeedJson('seed-data', 'quiz-defaults.seed.json');
  for (const quiz of QUIZZES) {
    const created = await prisma.quizLanding.create({
      data: {
        slug: quiz.slug,
        domain: (options[quiz.domainKey] || '').trim() || null,
        isActive: true,
        promoText: 'Держим выгодные цены. Гарантия лучшей цены. Рассрочка.',
        primaryColor: defaults.theme.accentColor,
        theme: defaults.theme,
        displayPhone: options.displayPhone ?? '',
        city: options.city ?? '',
        successTitle: 'Спасибо за уделённое время!',
        consentText: defaults.consent.consentText,
        consentLinkText: defaults.consent.consentLinkText,
        privacyPolicyTitle: defaults.consent.privacyPolicyTitle,
        notifyEmails: [],
        notifyTelegramIds: [],
        notifyPhones: [],
        ...quiz.landing,
        steps: { create: quizStepCreateInput(readSeedJson('seed-data', quiz.stepsFile)) },
      },
    });
    console.log(`✅ Quiz created: ${created.title} (${created.slug})`);
  }
}

/**
 * @param {PrismaClient} prisma
 * @param {{ quiz?: { mebelDomain?: string; remontDomain?: string; city?: string; displayPhone?: string } }} [options]
 *   Значения квизов при создании; по умолчанию пустые — их заполняет компания.
 * @returns {Promise<{ mobileNavItems: number, contractTemplates: Record<string, number> }>}
 */
async function seedSystemContent(prisma, options = {}) {
  await ensureAdminNotificationsBlock(prisma);
  await ensureReviewsBlock(prisma);
  await seedProductCardBadges(prisma);
  const mobileNavItems = await seedMobileNav(prisma);

  // Библиотека шаблонов: докладываем дефолт только на пустую вкладку; существующие пресеты
  // (в т.ч. на нестандартных вкладках и без флага «по умолчанию») не архивируем и не меняем.
  const contractTemplates = {};
  for (const kind of CONTRACT_TEMPLATE_KINDS) {
    contractTemplates[kind] = await seedContractTemplatePresets(prisma, kind, {
      additiveOnly: true,
    });
  }

  await seedQuizzes(prisma, { ...(options.quiz ?? {}) });

  return { mobileNavItems, contractTemplates };
}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL не задан (в контейнере backend он есть в environment).');
    process.exit(1);
  }
  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient();
  try {
    console.log('🧩 Системный сид (чистый старт)...');
    const report = await seedSystemContent(prisma);
    const templates = Object.entries(report.contractTemplates)
      .map(([kind, count]) => `${kind}: ${count}`)
      .join(', ');
    console.log('✅ Настройки уведомлений и отзывов, справочник бейджей');
    console.log(`✅ Мобильное меню: создано кнопок по умолчанию: ${report.mobileNavItems}`);
    console.log(`✅ Библиотека шаблонов документов (${templates})`);
    console.log('✅ Квизы «Мебель на заказ» и «Ремонт и отделка»');

    if ((await prisma.user.count()) === 0) {
      console.log('\n⚠️  Пользователей нет. Создайте супер-администратора:');
      console.log('    docker compose exec backend node prisma/create-super-admin.cjs');
    }
    console.log(
      '\n🎉 Готово. Войдите супер-администратором и пройдите мастер настройки: /admin/settings/company/setup\n',
    );
  } finally {
    await prisma.$disconnect();
  }
}

module.exports = { seedSystemContent };

if (require.main === module) {
  main().catch((e) => {
    console.error('❌ System seed failed:', e);
    process.exit(1);
  });
}
