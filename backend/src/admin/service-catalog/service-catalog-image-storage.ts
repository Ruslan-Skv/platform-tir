import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Картинки каталога ремонта (hero, фон карточки категории, фон этапа, фон CTA) хранятся
 * файлами в uploads/service-catalog, а в БД лежит путь до файла.
 *
 * Раньше админка писала в базу base64 data URL: 11 фонов карточек + hero весили 2,3 МБ,
 * попадали в каждый ответ /service-catalog и в HTML страницы /catalog/services — она весила
 * 5 МБ и открывалась секунду вместо 0,1 с. Существующие base64 перенесены в файлы скриптом
 * prisma/migrate-service-catalog-images-to-uploads.cjs (тот же каталог и формат пути).
 */

/** Каталог внутри uploads/ — совпадает с миграционным скриптом. */
const UPLOADS_DIR_NAME = 'service-catalog';
const UPLOADS_URL_PREFIX = `/uploads/${UPLOADS_DIR_NAME}/`;

/** Допустимые форматы → расширение файла. SVG не принимаем: исполняет скрипты при открытии с того же origin. */
const IMAGE_EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};
const IMAGE_EXTS = new Set(Object.values(IMAGE_EXT_BY_MIME));

/** Сообщение об отказе — общее для fileFilter контроллера и сервиса. Список берётся из разрешённых форматов. */
export const UNSUPPORTED_SERVICE_CATALOG_IMAGE_MESSAGE = `Допустимы только изображения: ${[
  ...IMAGE_EXTS,
]
  .map((ext) => ext.slice(1))
  .join(', ')}`;

/** Расширение файла: по имени загруженного файла, а если оно не информативно — по MIME-типу. null — формат не поддерживается. */
export function resolveServiceCatalogImageExt(
  originalname?: string,
  mimetype?: string,
): string | null {
  const extFromName = path.extname(originalname ?? '').toLowerCase();
  if (extFromName === '.jpeg') return '.jpg';
  if (IMAGE_EXTS.has(extFromName)) return extFromName;
  return IMAGE_EXT_BY_MIME[mimetype ?? ''] ?? null;
}

/** Имя файла: время + случайный суффикс — перезаливка всегда даёт новый путь (статика uploads кэшируется как immutable). */
export function buildServiceCatalogImageFilename(ext: string): string {
  return `service-catalog-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
}

/**
 * Публичный путь к картинке — относительный, а не абсолютный как у «Окон»: публичная страница
 * и меню подставляют значение как есть, а относительный путь работает и в dev (Next проксирует
 * /uploads на бэкенд), и в проде за nginx, и не зависит от API_BASE_URL.
 */
export function serviceCatalogImageUrl(filename: string): string {
  return `${UPLOADS_URL_PREFIX}${filename}`;
}

/** Синхронно: колбэк `destination` multer — синхронный. */
export function ensureServiceCatalogUploadsDir(): string {
  const dir = path.join(process.cwd(), 'uploads', UPLOADS_DIR_NAME);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Переносит временный файл multer на постоянное место и возвращает публичный путь. */
export async function saveServiceCatalogUpload(
  tempPath: string,
  filename: string,
): Promise<string> {
  const destPath = path.join(ensureServiceCatalogUploadsDir(), filename);
  try {
    await fs.promises.rename(tempPath, destPath);
  } catch (error) {
    // не оставляем под временным именем то, что не удалось перенести
    await fs.promises.unlink(tempPath).catch(() => undefined);
    throw error;
  }
  return serviceCatalogImageUrl(filename);
}
