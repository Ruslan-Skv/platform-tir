/**
 * Наполнение раздела «Натяжные потолки»: настройки страницы (hero, преимущества,
 * сравнение с альтернативами, конструкции, световые решения, калькулятор,
 * этапы, FAQ) и виды полотен (глянец, сатин, матовый) в служебной группировке.
 * Контент — в prisma/data/stretch-ceilings-section.json.
 *
 * Запуск из каталога backend:
 *   npm run prisma:seed-stretch-ceilings-section
 *
 * Режимы:
 *   по умолчанию — только создаёт недостающее (виды полотен/настройки),
 *                  существующие записи НЕ трогает (защита правок, сделанных в админке);
 *                  производители, отсутствующие в JSON, скрываются с сайта (isActive=false)
 *                  вместе со своими полотнами; пункты меню/футера обновляются на /stretch-ceilings;
 *   STRETCH_CEILINGS_FORCE=1 — дополнительно обновляет контент существующих видов
 *                  полотен и настройки страницы данными из JSON (загруженные в админке
 *                  изображения и переключатели блоков сохраняются).
 *
 * Идемпотентно: повторный запуск безопасен.
 */

import { PrismaClient } from '@prisma/client';
import { config } from 'dotenv';
import * as path from 'path';

import data from './data/stretch-ceilings-section.json';

config({ path: path.join(process.cwd(), '.env') });
config({ path: path.join(__dirname, '..', '.env') });
// Монорепозиторий: часто единственный .env в корне проекта (не в backend/)
config({ path: path.join(__dirname, '..', '..', '.env') });

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL не задан (см. backend/.env)');
}

const FORCE = process.env.STRETCH_CEILINGS_FORCE === '1';

const prisma = new PrismaClient();

type SeedFabric = {
  slug: string;
  name: string;
  textureType: string | null;
  tagline: string | null;
  videoUrl?: string | null;
  description: string;
  width: string | null;
  priceFrom: number | null;
  advantages: string[];
  characteristics: { label: string; value: string }[];
  badge: string | null;
  sortOrder: number;
};

type SeedManufacturer = {
  slug: string;
  name: string;
  country: string | null;
  description: string;
  sortOrder: number;
  fabrics: SeedFabric[];
};

const { settings: seedSettings, manufacturers } = data as {
  settings: {
    title: string;
    subtitle: string;
    description: string;
    seoTitle: string;
    seoDescription: string;
    heroNotes: { icon: string | null; text: string }[];
    advantagesTitle: string | null;
    comparisonTitle: string;
    comparisonNote: string;
    constructionsTitle: string | null;
    lightingTitle: string | null;
    calcTitle: string;
    calcNote: string;
    advantages: { title: string; text: string }[];
    comparisonItems: {
      name: string;
      isStretch: boolean;
      installTime: string;
      labor: string;
      basePrep: string;
      heightLoss: string;
      moisture: string;
      surface: string;
      communications: string;
      repair: string;
      lifespan: string;
      costLevel: string;
    }[];
    constructions: { title: string; text: string }[];
    lighting: { title: string; text: string }[];
    steps: { title: string; description: string }[];
    faq: { question: string; answer: string }[];
  };
  manufacturers: SeedManufacturer[];
};

async function seedPageSettings() {
  const existing = await prisma.stretchCeilingsPageBlock.findUnique({
    where: { id: 'main' },
  });
  if (existing && !FORCE) {
    console.log('ℹ️ Потолки: настройки страницы уже существуют — не трогаем (правки админки)');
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
    constructionsTitle: seedSettings.constructionsTitle,
    lightingTitle: seedSettings.lightingTitle,
    calcTitle: seedSettings.calcTitle,
    calcNote: seedSettings.calcNote,
    advantages: seedSettings.advantages,
    comparisonItems: seedSettings.comparisonItems,
    constructions: seedSettings.constructions,
    lighting: seedSettings.lighting,
    steps: seedSettings.steps,
    faq: seedSettings.faq,
  };

  if (existing) {
    // FORCE: обновляем тексты и JSON-контент, но сохраняем изображения и переключатели,
    // выставленные в админке (hero, CTA-фон, calcShow и т.д.)
    await prisma.stretchCeilingsPageBlock.update({
      where: { id: 'main' },
      data: content,
    });
    console.log('✅ Потолки: настройки страницы обновлены контентом из JSON (FORCE)');
    return;
  }

  await prisma.stretchCeilingsPageBlock.create({
    data: {
      id: 'main',
      ...content,
    },
  });
  console.log('✅ Потолки: созданы настройки страницы (hero, блоки, этапы, FAQ)');
}

async function seedManufacturersWithFabrics() {
  let createdManufacturers = 0;
  let updatedManufacturers = 0;
  let createdFabrics = 0;
  let updatedFabrics = 0;

  for (const manufacturer of manufacturers) {
    const existingManufacturer = await prisma.ceilingManufacturer.findUnique({
      where: { slug: manufacturer.slug },
    });
    let manufacturerId = existingManufacturer?.id;

    if (!existingManufacturer) {
      manufacturerId = (
        await prisma.ceilingManufacturer.create({
          data: {
            name: manufacturer.name,
            slug: manufacturer.slug,
            country: manufacturer.country,
            description: manufacturer.description,
            sortOrder: manufacturer.sortOrder,
          },
        })
      ).id;
      createdManufacturers++;
    } else if (FORCE) {
      await prisma.ceilingManufacturer.update({
        where: { id: manufacturerId },
        data: {
          name: manufacturer.name,
          country: manufacturer.country,
          description: manufacturer.description,
          sortOrder: manufacturer.sortOrder,
        },
      });
      updatedManufacturers++;
    }

    for (const fabric of manufacturer.fabrics) {
      const payload = {
        manufacturerId: manufacturerId!,
        slug: fabric.slug,
        name: fabric.name,
        textureType: fabric.textureType,
        tagline: fabric.tagline,
        videoUrl: fabric.videoUrl ?? null,
        description: fabric.description,
        width: fabric.width,
        priceFrom: fabric.priceFrom,
        characteristics: fabric.characteristics,
        advantages: fabric.advantages,
        badge: fabric.badge,
        sortOrder: fabric.sortOrder,
      };
      const existingFabric = await prisma.ceilingFabric.findUnique({
        where: { slug: fabric.slug },
      });
      if (!existingFabric) {
        await prisma.ceilingFabric.create({ data: payload });
        createdFabrics++;
      } else if (FORCE) {
        await prisma.ceilingFabric.update({ where: { slug: fabric.slug }, data: payload });
        updatedFabrics++;
      }
    }
    console.log(
      `✅ Потолки: группировка ${manufacturer.name} — видов полотен: ${manufacturer.fabrics.length}` +
        (FORCE ? '' : ' (существующие записи не менялись)'),
    );
  }

  // Публичная страница показывает только виды полотен из актуального набора:
  // скрываем группировки, которых больше нет в JSON (вместе с их полотнами).
  const seedSlugs = manufacturers.map((m) => m.slug);
  const stale = await prisma.ceilingManufacturer.findMany({
    where: { slug: { notIn: seedSlugs }, isActive: true },
  });
  for (const manufacturer of stale) {
    await prisma.ceilingManufacturer.update({
      where: { id: manufacturer.id },
      data: { isActive: false },
    });
    console.log(`🙈 Потолки: группировка «${manufacturer.name}» скрыта с сайта (не в JSON)`);
  }

  console.log(
    `📊 Потолки: создано группировок ${createdManufacturers}, видов полотен ${createdFabrics}` +
      (FORCE
        ? `, обновлено группировок ${updatedManufacturers}, видов полотен ${updatedFabrics}`
        : ''),
  );
}

/** Пункт меню «Натяжные потолки» верхнего уровня ведёт на раздел /stretch-ceilings. */
async function seedNavigationItem() {
  const existing = await prisma.navigationItem.findFirst({
    where: { name: 'Натяжные потолки' },
  });
  if (!existing) {
    // Возможно, пункт назван «Потолки»
    const alt = await prisma.navigationItem.findFirst({ where: { name: 'Потолки' } });
    if (alt) {
      await prisma.navigationItem.update({
        where: { id: alt.id },
        data: {
          name: 'Натяжные потолки',
          href: '/stretch-ceilings',
          hasDropdown: false,
          isActive: true,
        },
      });
      console.log('✅ Потолки: пункт меню «Потолки» переименован и ведёт на /stretch-ceilings');
      return;
    }
    const all = await prisma.navigationItem.findMany({ orderBy: { sortOrder: 'asc' } });
    const anchor = all.find((n) => n.href === '/windows') ?? all.find((n) => n.name === 'Акции');
    let sortOrder = all.length;
    if (anchor) {
      // Ставим сразу после «Окна» (или перед «Акции»)
      await prisma.navigationItem.updateMany({
        where: { sortOrder: { gt: anchor.sortOrder } },
        data: { sortOrder: { increment: 1 } },
      });
      sortOrder = anchor.sortOrder + 1;
    }
    await prisma.navigationItem.create({
      data: { name: 'Натяжные потолки', href: '/stretch-ceilings', hasDropdown: false, sortOrder },
    });
    console.log('✅ Потолки: добавлен пункт меню «Натяжные потолки» → /stretch-ceilings');
    return;
  }
  if (existing.href !== '/stretch-ceilings' || !existing.isActive) {
    await prisma.navigationItem.update({
      where: { id: existing.id },
      data: { href: '/stretch-ceilings', hasDropdown: false, isActive: true },
    });
    console.log(`✅ Потолки: пункт меню обновлён: ${existing.href} → /stretch-ceilings`);
  }
}

/** Ссылка «Потолки»/«Натяжные потолки» в футере ведёт на раздел (чинит битый /ceilings). */
async function seedFooterLink() {
  const links = await prisma.footerSectionLink.findMany({
    where: { name: { in: ['Потолки', 'Натяжные потолки'] } },
  });
  for (const link of links) {
    if (link.href !== '/stretch-ceilings') {
      await prisma.footerSectionLink.update({
        where: { id: link.id },
        data: { href: '/stretch-ceilings' },
      });
      console.log(
        `✅ Потолки: ссылка футера «${link.name}» обновлена: ${link.href} → /stretch-ceilings`,
      );
    }
  }
}

async function main() {
  console.log(
    FORCE
      ? '⚡ Режим: STRETCH_CEILINGS_FORCE=1 (обновление контента)'
      : '🛡️ Режим: только недостающее (правки админки не трогаем)',
  );
  await seedPageSettings();
  await seedManufacturersWithFabrics();
  await seedNavigationItem();
  await seedFooterLink();
  const [manufacturerCount, fabricCount] = await Promise.all([
    prisma.ceilingManufacturer.count(),
    prisma.ceilingFabric.count(),
  ]);
  console.log(
    `✅ Потолки: итого в БД группировок ${manufacturerCount}, видов полотен ${fabricCount}`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
