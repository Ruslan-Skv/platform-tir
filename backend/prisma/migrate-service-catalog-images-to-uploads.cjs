/**
 * Перенос картинок каталога ремонта из базы в файлы (production-friendly, без ts-node).
 *
 * Админка хранила картинки (hero, фон карточки категории, фон этапа, фон CTA) прямо в базе
 * как base64 data URL. Они попадали в каждый ответ /service-catalog и в HTML страницы
 * /catalog/services — она весила 5 МБ и открывалась секунду вместо 0,1 с. Теперь админка
 * грузит файлы через POST /admin/service-catalog/upload, а этот скрипт разово переносит
 * то, что уже лежит в базе: декодирует base64, кладёт файл в uploads/service-catalog
 * (тот же каталог и формат пути, что у эндпоинта) и записывает в поле путь
 * /uploads/service-catalog/<имя>.
 *
 * Поля: ServiceCatalogCategory.image, .cardBackgroundImage;
 *       ServiceCatalogBlock.heroImageUrl, .ctaBackgroundImage, .steps[*].backgroundImage.
 * Значения-URL и пустые поля не трогает. Идемпотентен: после переноса data:-URL в базе
 * не остаётся, повторный запуск ничего не находит.
 *
 * Порядок безопасный: сначала пишутся все файлы, и только потом в одной транзакции
 * обновляется база. Если на любом шаге ошибка — база остаётся прежней, файлы удаляются.
 *
 * Usage:
 *   node prisma/migrate-service-catalog-images-to-uploads.cjs           # dry-run: только показать
 *   node prisma/migrate-service-catalog-images-to-uploads.cjs --apply   # перенести
 * Docker:
 *   docker compose exec backend node prisma/migrate-service-catalog-images-to-uploads.cjs
 *   docker compose exec backend node prisma/migrate-service-catalog-images-to-uploads.cjs --apply
 *
 * Файлы попадают в volume uploads (backend_uploads), поэтому на проде запускать нужно
 * в контейнере бэкенда, а не с хоста. Перед --apply — бэкап, как перед любой правкой
 * данных (scripts/backup.sh).
 *
 * Env: DATABASE_URL (на проде задаёт docker-compose)
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Каталог и формат пути — как у эндпоинта загрузки
// (src/admin/service-catalog/service-catalog-image-storage.ts); менять согласованно.
const UPLOADS_DIR_NAME = 'service-catalog';
const URL_PREFIX = `/uploads/${UPLOADS_DIR_NAME}/`;
const FILE_PREFIX = 'service-catalog-migrated';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** data URL → { mime, buffer } либо null, если это не data URL. Бросает ошибку, если раскодировать не удалось. */
function parseImageDataUrl(value) {
  if (typeof value !== 'string') return null;
  const match = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+)(;[^,]*)?,(.+)$/is.exec(value.trim());
  if (!match) return null;

  const mime = match[1].toLowerCase();
  const params = (match[2] || '').toLowerCase().split(';');
  if (!params.includes('base64')) {
    throw new Error(`data URL не в base64 (${match[2] || 'без параметров'})`);
  }

  const base64 = match[3].replace(/\s+/g, '');
  // контроль целостности: раскодированное должно кодироваться обратно в тот же base64
  const buffer = Buffer.from(base64, 'base64');
  if (
    !/^[a-z0-9+/]+={0,2}$/i.test(base64) ||
    buffer.toString('base64').replace(/=+$/, '') !== base64.replace(/=+$/, '')
  ) {
    throw new Error('base64 повреждён');
  }
  return { mime, buffer };
}

/**
 * Расширение по содержимому файла (сигнатуре), а не по заявленному MIME: файл раздаётся
 * статикой с типом по расширению и X-Content-Type-Options: nosniff — тип обязан совпадать.
 * null — формат не поддерживается (эндпоинт загрузки принимает те же четыре).
 */
function detectExt(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return '.jpg';
  }
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG_SIGNATURE)) return '.png';
  if (buffer.length >= 6 && buffer.toString('latin1', 0, 3) === 'GIF') return '.gif';
  if (
    buffer.length >= 12 &&
    buffer.toString('latin1', 0, 4) === 'RIFF' &&
    buffer.toString('latin1', 8, 12) === 'WEBP'
  ) {
    return '.webp';
  }
  return null;
}

/** Все места, где может лежать картинка. */
function collectSlots(categories, blocks) {
  const slots = [];
  for (const category of categories) {
    const record = { type: 'category', id: category.id, name: category.name, slug: category.slug };
    for (const field of ['image', 'cardBackgroundImage']) {
      slots.push({ record, field, value: category[field] });
    }
  }
  for (const block of blocks) {
    const record = { type: 'block', id: block.id, title: block.title };
    for (const field of ['heroImageUrl', 'ctaBackgroundImage']) {
      slots.push({ record, field, value: block[field] });
    }
    const steps = Array.isArray(block.steps) ? block.steps : [];
    steps.forEach((step, index) => {
      if (step && typeof step === 'object') {
        slots.push({ record, field: 'steps', index, value: step.backgroundImage });
      }
    });
  }
  return slots;
}

function describeSlot(slot) {
  const record =
    slot.record.type === 'category'
      ? `категория «${slot.record.name}» (${slot.record.slug})`
      : `блок «${slot.record.title || slot.record.id}»`;
  return {
    where: record,
    field: slot.field === 'steps' ? `steps[${slot.index}].backgroundImage` : slot.field,
  };
}

/** Решает, что переносить: images — готовые к записи, skipped — data URL, которые оставить как есть. */
function buildPlan(slots) {
  const images = [];
  const skipped = [];
  for (const slot of slots) {
    let parsed;
    try {
      parsed = parseImageDataUrl(slot.value);
    } catch (error) {
      skipped.push({ ...describeSlot(slot), reason: error.message });
      continue;
    }
    if (!parsed) continue;

    const ext = detectExt(parsed.buffer);
    if (!ext) {
      skipped.push({ ...describeSlot(slot), reason: `формат не поддерживается (${parsed.mime})` });
      continue;
    }
    images.push({ ...slot, mime: parsed.mime, buffer: parsed.buffer, ext });
  }
  return { images, skipped };
}

/**
 * Пишет файлы в каталог загрузок и проставляет каждому image.url. Базу не трогает.
 * Одинаковые картинки получают один общий файл. Флаг wx — никогда не перезаписать существующее.
 */
function writeImages(images, uploadsDir) {
  fs.mkdirSync(uploadsDir, { recursive: true });
  const urlByContent = new Map();
  const stamp = Date.now();
  images.forEach((image, index) => {
    const hash = crypto.createHash('sha1').update(image.buffer).digest('hex');
    let url = urlByContent.get(hash);
    if (!url) {
      const suffix = crypto.randomBytes(4).toString('hex');
      const filename = `${FILE_PREFIX}-${stamp}-${index + 1}-${suffix}${image.ext}`;
      fs.writeFileSync(path.join(uploadsDir, filename), image.buffer, { flag: 'wx' });
      url = `${URL_PREFIX}${filename}`;
      urlByContent.set(hash, url);
    }
    image.url = url;
  });
}

/** Новый массив steps: заменяет backgroundImage только у этапов из stepImages, остальное не трогает. */
function replaceStepBackgrounds(steps, stepImages) {
  return steps.map((step, index) => {
    const image = stepImages.find((candidate) => candidate.index === index);
    return image ? { ...step, backgroundImage: image.url } : step;
  });
}

/** Данные обновления, сгруппированные по записям: категории и блоки по id, фоны этапов — по блоку. */
function groupUpdates(images) {
  const categoryData = new Map();
  const blockData = new Map();
  const stepImagesByBlock = new Map();
  for (const image of images) {
    const { record } = image;
    if (record.type === 'category') {
      categoryData.set(record.id, { ...categoryData.get(record.id), [image.field]: image.url });
      continue;
    }
    if (image.field === 'steps') {
      stepImagesByBlock.set(record.id, [...(stepImagesByBlock.get(record.id) ?? []), image]);
    } else {
      blockData.set(record.id, { ...blockData.get(record.id), [image.field]: image.url });
    }
  }
  return { categoryData, blockData, stepImagesByBlock };
}

/** Обновляет базу одной транзакцией: все записи или ничего. */
async function updateDatabase(prisma, images, blocks) {
  const { categoryData, blockData, stepImagesByBlock } = groupUpdates(images);
  await prisma.$transaction(
    async (tx) => {
      for (const [id, data] of categoryData) {
        await tx.serviceCatalogCategory.update({ where: { id }, data });
      }
      for (const block of blocks) {
        const stepImages = stepImagesByBlock.get(block.id) ?? [];
        const data = blockData.get(block.id) ?? {};
        if (stepImages.length > 0) data.steps = replaceStepBackgrounds(block.steps, stepImages);
        if (Object.keys(data).length > 0) {
          await tx.serviceCatalogBlock.update({ where: { id: block.id }, data });
        }
      }
    },
    { maxWait: 10_000, timeout: 60_000 },
  );
}

function formatSize(bytes) {
  if (bytes === 0) return '0 КБ';
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} МБ`;
  return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
}

/** Печатает план переноса (до записи файлов). Возвращает суммарный размер картинок. */
function printPlan(images, skipped) {
  const totalBytes = images.reduce((sum, image) => sum + image.buffer.length, 0);
  console.log(`\nНайдено картинок в базе: ${images.length} (${formatSize(totalBytes)})`);
  for (const image of images) {
    const { where, field } = describeSlot(image);
    console.log(
      `  ${where} · ${field}: ${formatSize(image.buffer.length)} (${image.mime}) → файл ${image.ext}`,
    );
  }
  if (skipped.length > 0) {
    console.log(`\nПропущено (останутся как есть, замените через админку): ${skipped.length}`);
    for (const item of skipped) {
      console.log(`  ${item.where} · ${item.field}: ${item.reason}`);
    }
  }
  return totalBytes;
}

/** Печатает, куда попала каждая картинка (после успешного обновления базы). */
function printResult(images, totalBytes) {
  console.log(
    `\n✅ Перенесено ${images.length} картинок (${formatSize(totalBytes)}) в uploads/${UPLOADS_DIR_NAME}, база обновлена:`,
  );
  for (const image of images) {
    const { where, field } = describeSlot(image);
    console.log(`  ${where} · ${field} → ${image.url}`);
  }
}

async function main() {
  const apply = process.argv.includes('--apply');
  // Порядок важен: сначала backend/.env (локальный localhost), затем корень репозитория.
  // В Docker-контейнере переменные задаёт docker-compose, файла может не быть — это нормально.
  require('dotenv').config({ path: path.resolve(process.cwd(), '.env') });
  require('dotenv').config({ path: path.resolve(process.cwd(), '../.env') });
  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient();

  try {
    const [categories, blocks] = await Promise.all([
      prisma.serviceCatalogCategory.findMany({
        select: { id: true, name: true, slug: true, image: true, cardBackgroundImage: true },
        orderBy: { sortOrder: 'asc' },
      }),
      prisma.serviceCatalogBlock.findMany({
        select: {
          id: true,
          title: true,
          heroImageUrl: true,
          ctaBackgroundImage: true,
          steps: true,
        },
      }),
    ]);

    console.log('Каталог ремонта: перенос картинок из базы в файлы');
    console.log(
      `Режим: ${apply ? '--apply (запись)' : 'dry-run (без --apply ничего не меняется)'}`,
    );
    console.log(`Категорий: ${categories.length}, блоков: ${blocks.length}`);

    const { images, skipped } = buildPlan(collectSlots(categories, blocks));
    const totalBytes = printPlan(images, skipped);

    if (images.length === 0) {
      console.log('\nНечего переносить: data:-URL в базе не осталось.');
      return;
    }
    if (!apply) {
      console.log('\nЭто dry-run. Чтобы перенести, запустите с --apply.');
      return;
    }

    const uploadsDir = path.join(process.cwd(), 'uploads', UPLOADS_DIR_NAME);
    writeImages(images, uploadsDir);
    try {
      await updateDatabase(prisma, images, blocks);
    } catch (error) {
      // база не изменилась — файлы этого запуска тоже убираем
      for (const url of new Set(images.map((image) => image.url))) {
        fs.rmSync(path.join(uploadsDir, url.slice(URL_PREFIX.length)), { force: true });
      }
      throw error;
    }

    printResult(images, totalBytes);
    if (skipped.length > 0) {
      console.log(`⚠️ Пропущено ${skipped.length} — замените эти картинки через админку.`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

module.exports = {
  URL_PREFIX,
  parseImageDataUrl,
  detectExt,
  collectSlots,
  buildPlan,
  writeImages,
  replaceStepBackgrounds,
};

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
