/**
 * Прод-версия сида раздела «Жалюзи» (CommonJS, без ts-node).
 * Контент — в prisma/data/blinds-section.json. Цен и калькулятора в разделе нет.
 *
 * Создаёт недостающее: настройки страницы (тексты, преимущества, ткани
 * и механизмы со сравнением, этапы, FAQ), категории изделий (рулонные, зебра,
 * вертикальные, горизонтальные, плиссе) с системами, пункт меню «Жалюзи» → /blinds.
 * Существующие записи не трогает (правки админки сохраняются).
 * BLINDS_FORCE=1 — обновить контент существующих категорий, изделий
 * и настройки страницы из JSON (загруженные в админке изображения,
 * видео изделий и переключатели блоков сохраняются).
 *
 * Usage:
 *   локально:  cd backend && node prisma/seed-blinds.cjs
 *   Docker:    docker compose exec backend node prisma/seed-blinds.cjs
 *   Docker c обновлением контента:
 *              docker compose exec -e BLINDS_FORCE=1 backend node prisma/seed-blinds.cjs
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
const data = require('./data/blinds-section.json');

const FORCE = process.env.BLINDS_FORCE === '1';
const prisma = new PrismaClient();

const { settings: seedSettings, categories } = data;

/** Ключ картинки карточки материала в сохранённом JSON: «группа → карточка». */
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
  const existing = await prisma.blindsPageBlock.findUnique({ where: { id: 'main' } });
  if (existing && !FORCE) {
    console.log('ℹ️ Жалюзи: настройки страницы уже существуют — не трогаем (правки админки)');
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
    comparisonTitle: seedSettings.comparisonTitle,
    comparisonNote: seedSettings.comparisonNote,
    materialsTitle: seedSettings.materialsTitle,
    materialsComparisonNote: seedSettings.materialsComparisonNote,
    advantages: seedSettings.advantages,
    materials: withSavedMaterialImages(seedSettings.materials, existing?.materials),
    steps: seedSettings.steps,
    faq: seedSettings.faq,
  };

  if (existing) {
    // FORCE: обновляем тексты и JSON-контент, но сохраняем изображения и переключатели,
    // выставленные в админке (hero, CTA-фон, показ блоков и т.д.)
    await prisma.blindsPageBlock.update({ where: { id: 'main' }, data: content });
    console.log('✅ Жалюзи: настройки страницы обновлены контентом из JSON (FORCE)');
    return;
  }

  await prisma.blindsPageBlock.create({
    data: {
      id: 'main',
      ...content,
    },
  });
  console.log(
    '✅ Жалюзи: созданы настройки страницы (hero, преимущества, ткани и механизмы, этапы, FAQ)',
  );
}

async function seedCategoriesWithProducts() {
  let createdCategories = 0;
  let updatedCategories = 0;
  let createdProducts = 0;
  let updatedProducts = 0;

  for (const category of categories) {
    const existingCategory = await prisma.blindsCategory.findUnique({
      where: { slug: category.slug },
    });
    let categoryId = existingCategory && existingCategory.id;

    if (!existingCategory) {
      categoryId = (
        await prisma.blindsCategory.create({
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
      await prisma.blindsCategory.update({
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
        mountType: product.mountType,
        material: product.material,
        controlType: product.controlType,
        characteristics: product.characteristics,
        advantages: product.advantages,
        badge: product.badge,
        sortOrder: product.sortOrder,
      };
      const existingProduct = await prisma.blindsProduct.findUnique({
        where: { slug: product.slug },
      });
      if (!existingProduct) {
        await prisma.blindsProduct.create({ data: payload });
        createdProducts += 1;
      } else if (FORCE) {
        // Видео, как и картинки, добавляют в админке: если в JSON его нет — сохраняем добавленное
        const videoUrl = product.videoUrl || existingProduct.videoUrl;
        await prisma.blindsProduct.update({
          where: { slug: product.slug },
          data: { ...payload, videoUrl },
        });
        updatedProducts += 1;
      }
    }
    console.log(
      `✅ Жалюзи: категория ${category.name} — изделий: ${category.products.length}` +
        (FORCE ? '' : ' (существующие записи не менялись)'),
    );
  }

  console.log(
    `📊 Жалюзи: создано категорий ${createdCategories}, изделий ${createdProducts}` +
      (FORCE ? `, обновлено категорий ${updatedCategories}, изделий ${updatedProducts}` : ''),
  );
}

/** Пункт меню «Жалюзи» верхнего уровня ведёт на раздел /blinds. */
async function seedNavigationItem() {
  const existing = await prisma.navigationItem.findFirst({
    where: { name: 'Жалюзи' },
  });
  if (!existing) {
    const all = await prisma.navigationItem.findMany({ orderBy: { sortOrder: 'asc' } });
    // Ставим после «Натяжные потолки» или «Окна» (что найдётся), иначе перед «Акции»
    const anchor =
      all.find((n) => n.href === '/stretch-ceilings') ??
      all.find((n) => n.href === '/windows') ??
      all.find((n) => n.name === 'Акции');
    let sortOrder = all.length;
    if (anchor) {
      await prisma.navigationItem.updateMany({
        where: { sortOrder: { gt: anchor.sortOrder } },
        data: { sortOrder: { increment: 1 } },
      });
      sortOrder = anchor.sortOrder + 1;
    }
    await prisma.navigationItem.create({
      data: { name: 'Жалюзи', href: '/blinds', hasDropdown: false, sortOrder },
    });
    console.log('✅ Жалюзи: добавлен пункт меню «Жалюзи» → /blinds');
    return;
  }
  if (existing.href !== '/blinds' || !existing.isActive) {
    await prisma.navigationItem.update({
      where: { id: existing.id },
      data: { href: '/blinds', hasDropdown: false, isActive: true },
    });
    console.log(`✅ Жалюзи: пункт меню обновлён: ${existing.href} → /blinds`);
  }
}

/** Ссылка «Жалюзи» в футере ведёт на раздел /blinds. */
async function seedFooterLink() {
  const links = await prisma.footerSectionLink.findMany({
    where: { name: 'Жалюзи' },
  });
  for (const link of links) {
    if (link.href !== '/blinds') {
      await prisma.footerSectionLink.update({
        where: { id: link.id },
        data: { href: '/blinds' },
      });
      console.log(`✅ Жалюзи: ссылка футера «${link.name}» обновлена: ${link.href} → /blinds`);
    }
  }
}

async function main() {
  console.log(
    FORCE
      ? '⚡ Режим: BLINDS_FORCE=1 (обновление контента)'
      : '🛡️ Режим: только недостающее (правки админки не трогаем)',
  );
  await seedPageSettings();
  await seedCategoriesWithProducts();
  await seedNavigationItem();
  await seedFooterLink();
  const [categoryCount, productCount] = await Promise.all([
    prisma.blindsCategory.count(),
    prisma.blindsProduct.count(),
  ]);
  console.log(`✅ Жалюзи: итого в БД категорий ${categoryCount}, изделий ${productCount}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
