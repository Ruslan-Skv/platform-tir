/**
 * Прод-версия сида раздела «Мебель» (CommonJS, без ts-node).
 * Контент — в prisma/data/furniture-section.json. Цен и калькулятора в разделе нет.
 *
 * Создаёт недостающее: настройки страницы (тексты, преимущества, материалы
 * и фурнитура со сравнением, этапы, FAQ), категории изделий (кухни, шкафы-купе,
 * гардеробные, прихожие, детская, мебель для ванной) с изделиями, пункт меню
 * «Мебель на заказ» → /furniture.
 * Существующие записи не трогает (правки админки сохраняются).
 * FURNITURE_FORCE=1 — обновить контент существующих категорий, изделий
 * и настройки страницы из JSON (загруженные в админке изображения
 * и переключатели блоков сохраняются).
 *
 * Usage:
 *   локально:  cd backend && node prisma/seed-furniture.cjs
 *   Docker:    docker compose exec backend node prisma/seed-furniture.cjs
 *   Docker c обновлением контента:
 *              docker compose exec -e FURNITURE_FORCE=1 backend node prisma/seed-furniture.cjs
 *
 * Env: DATABASE_URL (обязательно на проде)
 */

const path = require('path');

// Порядок важен: сначала backend/.env (локальный localhost), затем корень репозитория.
// В Docker-контейнере переменные задаёт docker-compose, файла может не быть — это нормально.
require('dotenv').config({ path: path.resolve(process.cwd(), '.env') });
require('dotenv').config({ path: path.resolve(process.cwd(), '../.env') });

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL не задан (на проде передайте переменные окружения контейнера)');
}

const { PrismaClient } = require('@prisma/client');
const data = require('./data/furniture-section.json');

const FORCE = process.env.FURNITURE_FORCE === '1';
const prisma = new PrismaClient();

const { settings: seedSettings, categories } = data;

/** Ключ картинки карточки материала в сохранённом JSON: «группа → материал». */
function materialImageKey(groupName, itemName) {
  return `${groupName}\u0000${itemName}`;
}

/** Картинки карточек материалов, загруженные в админке (по сохранённому в БД JSON). */
function collectMaterialImages(materials) {
  const images = new Map();
  if (!Array.isArray(materials)) return images;
  for (const group of materials) {
    if (typeof group?.name !== 'string' || !Array.isArray(group.items)) continue;
    for (const item of group.items) {
      if (typeof item?.name === 'string' && typeof item.imageUrl === 'string' && item.imageUrl) {
        images.set(materialImageKey(group.name, item.name), item.imageUrl);
      }
    }
  }
  return images;
}

/** Возвращает карточки материалов из JSON, подставляя картинки, загруженные в админке. */
function withSavedMaterialImages(groups, saved) {
  const images = collectMaterialImages(saved);
  return groups.map((group) => ({
    name: group.name,
    description: group.description,
    params: group.params,
    items: group.items.map((item) => ({
      ...item,
      imageUrl: images.get(materialImageKey(group.name, item.name)) ?? null,
    })),
  }));
}

async function seedPageSettings() {
  const existing = await prisma.furniturePageBlock.findUnique({ where: { id: 'main' } });
  if (existing && !FORCE) {
    console.log('ℹ️ Мебель: настройки страницы уже существуют — не трогаем (правки админки)');
    return;
  }

  const content = {
    title: seedSettings.title,
    subtitle: seedSettings.subtitle,
    description: seedSettings.description,
    seoTitle: seedSettings.seoTitle,
    seoDescription: seedSettings.seoDescription,
    heroNotes: seedSettings.heroNotes,
    advantagesTitle: seedSettings.advantagesTitle,
    materialsTitle: seedSettings.materialsTitle,
    comparisonNote: seedSettings.comparisonNote,
    advantages: seedSettings.advantages,
    materials: withSavedMaterialImages(seedSettings.materials, existing?.materials),
    steps: seedSettings.steps,
    faq: seedSettings.faq,
  };

  if (existing) {
    // FORCE: обновляем тексты и JSON-контент, но сохраняем изображения и переключатели,
    // выставленные в админке (hero, CTA-фон, показ блоков и т.д.)
    await prisma.furniturePageBlock.update({ where: { id: 'main' }, data: content });
    console.log('✅ Мебель: настройки страницы обновлены контентом из JSON (FORCE)');
    return;
  }

  await prisma.furniturePageBlock.create({
    data: {
      id: 'main',
      ...content,
    },
  });
  console.log('✅ Мебель: созданы настройки страницы (hero, преимущества, материалы, этапы, FAQ)');
}

async function seedCategoriesWithProducts() {
  let createdCategories = 0;
  let updatedCategories = 0;
  let createdProducts = 0;
  let updatedProducts = 0;

  for (const category of categories) {
    const existingCategory = await prisma.furnitureCategory.findUnique({
      where: { slug: category.slug },
    });
    let categoryId = existingCategory && existingCategory.id;

    if (!existingCategory) {
      categoryId = (
        await prisma.furnitureCategory.create({
          data: {
            name: category.name,
            slug: category.slug,
            description: category.description,
            sortOrder: category.sortOrder,
          },
        })
      ).id;
      createdCategories += 1;
    } else if (FORCE) {
      await prisma.furnitureCategory.update({
        where: { id: categoryId },
        data: {
          name: category.name,
          description: category.description,
          sortOrder: category.sortOrder,
        },
      });
      updatedCategories += 1;
    }

    for (const product of category.products) {
      const payload = {
        categoryId: categoryId,
        slug: product.slug,
        name: product.name,
        tagline: product.tagline,
        videoUrl: product.videoUrl ?? null,
        description: product.description,
        configuration: product.configuration,
        characteristics: product.characteristics,
        advantages: product.advantages,
        badge: product.badge,
        sortOrder: product.sortOrder,
      };
      const existingProduct = await prisma.furnitureProduct.findUnique({
        where: { slug: product.slug },
      });
      if (!existingProduct) {
        await prisma.furnitureProduct.create({ data: payload });
        createdProducts += 1;
      } else if (FORCE) {
        await prisma.furnitureProduct.update({ where: { slug: product.slug }, data: payload });
        updatedProducts += 1;
      }
    }
    console.log(
      `✅ Мебель: категория ${category.name} — изделий: ${category.products.length}` +
        (FORCE ? '' : ' (существующие записи не менялись)'),
    );
  }

  console.log(
    `📊 Мебель: создано категорий ${createdCategories}, изделий ${createdProducts}` +
      (FORCE ? `, обновлено категорий ${updatedCategories}, изделий ${updatedProducts}` : ''),
  );
}

/**
 * Пункт меню «Мебель на заказ» верхнего уровня ведёт на раздел /furniture
 * (раньше — на каталог товаров /catalog/products/custom-furniture).
 */
async function seedNavigationItem() {
  const existing = await prisma.navigationItem.findFirst({
    where: {
      OR: [
        { name: 'Мебель на заказ' },
        { name: 'Мебель' },
        { href: '/catalog/products/custom-furniture' },
      ],
    },
    orderBy: { sortOrder: 'asc' },
  });
  if (!existing) {
    const all = await prisma.navigationItem.findMany({ orderBy: { sortOrder: 'asc' } });
    // Ставим после «Жалюзи» (что найдётся), иначе перед «Акции»
    const anchor = all.find((n) => n.href === '/blinds') ?? all.find((n) => n.name === 'Акции');
    let sortOrder = all.length;
    if (anchor) {
      await prisma.navigationItem.updateMany({
        where: { sortOrder: { gt: anchor.sortOrder } },
        data: { sortOrder: { increment: 1 } },
      });
      sortOrder = anchor.sortOrder + 1;
    }
    await prisma.navigationItem.create({
      data: { name: 'Мебель на заказ', href: '/furniture', hasDropdown: false, sortOrder },
    });
    console.log('✅ Мебель: добавлен пункт меню «Мебель на заказ» → /furniture');
    return;
  }
  if (existing.href !== '/furniture' || !existing.isActive) {
    await prisma.navigationItem.update({
      where: { id: existing.id },
      data: { href: '/furniture', hasDropdown: false, isActive: true },
    });
    console.log(`✅ Мебель: пункт меню обновлён: ${existing.href} → /furniture`);
  }
}

/** Ссылка «Мебель» в футере ведёт на раздел /furniture. */
async function seedFooterLink() {
  const links = await prisma.footerSectionLink.findMany({
    where: { name: 'Мебель' },
  });
  for (const link of links) {
    if (link.href !== '/furniture') {
      await prisma.footerSectionLink.update({
        where: { id: link.id },
        data: { href: '/furniture' },
      });
      console.log(`✅ Мебель: ссылка футера «${link.name}» обновлена: ${link.href} → /furniture`);
    }
  }
}

async function main() {
  console.log(
    FORCE
      ? '⚡ Режим: FURNITURE_FORCE=1 (обновление контента)'
      : '🛡️ Режим: только недостающее (правки админки не трогаем)',
  );
  await seedPageSettings();
  await seedCategoriesWithProducts();
  await seedNavigationItem();
  await seedFooterLink();
  const [categoryCount, productCount] = await Promise.all([
    prisma.furnitureCategory.count(),
    prisma.furnitureProduct.count(),
  ]);
  console.log(`✅ Мебель: итого в БД категорий ${categoryCount}, изделий ${productCount}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
