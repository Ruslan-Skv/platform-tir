import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Файлы шаблона рамки для фото «Наши работы» (сам PNG-макет, картинки зон, шрифты)
 * хранятся в uploads/photo-template, а в конфиге шаблона лежит путь до файла.
 */

/** Каталог внутри uploads/. */
const UPLOADS_DIR_NAME = 'photo-template';
const UPLOADS_URL_PREFIX = `/uploads/${UPLOADS_DIR_NAME}/`;

/** SVG не принимаем: исполняет скрипты при открытии с того же origin. */
const IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.gif'] as const;
const FONT_EXTS = ['.ttf', '.otf', '.woff', '.woff2'] as const;
const ALLOWED_EXTS: ReadonlySet<string> = new Set([...IMAGE_EXTS, ...FONT_EXTS]);

/** MIME → расширение: запасной вариант, если расширение в имени файла не информативно. */
const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'font/ttf': '.ttf',
  'application/x-font-ttf': '.ttf',
  'application/font-sfnt': '.ttf',
  'font/otf': '.otf',
  'application/x-font-opentype': '.otf',
  'application/vnd.ms-opentype': '.otf',
  'font/woff': '.woff',
  'application/x-font-woff': '.woff',
  'application/font-woff': '.woff',
  'font/woff2': '.woff2',
  'application/x-font-woff2': '.woff2',
};

/** Сообщение об отказе — общее для fileFilter контроллера. Список берётся из разрешённых форматов. */
export const UNSUPPORTED_PHOTO_TEMPLATE_FILE_MESSAGE = `Допустимы только изображения (${IMAGE_EXTS.filter(
  (ext) => ext !== '.jpeg',
)
  .map((ext) => ext.slice(1))
  .join(', ')}) и шрифты (${FONT_EXTS.map((ext) => ext.slice(1)).join(', ')})`;

/** Расширение файла: по имени загруженного файла, а если оно не информативно — по MIME-типу. null — формат не поддерживается. */
export function resolvePhotoTemplateAssetExt(
  originalname?: string,
  mimetype?: string,
): string | null {
  const extFromName = path.extname(originalname ?? '').toLowerCase();
  if (extFromName === '.jpeg') return '.jpg';
  if (ALLOWED_EXTS.has(extFromName)) return extFromName;
  return EXT_BY_MIME[mimetype ?? ''] ?? null;
}

/** Имя файла: время + случайный суффикс — перезаливка всегда даёт новый путь (статика uploads кэшируется как immutable). */
export function buildPhotoTemplateAssetFilename(ext: string): string {
  return `photo-template-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
}

/** Публичный путь к файлу — относительный: работает и в dev (Next проксирует /uploads), и в проде за nginx. */
export function photoTemplateAssetUrl(filename: string): string {
  return `${UPLOADS_URL_PREFIX}${filename}`;
}

/** Синхронно: колбэк `destination` multer — синхронный. */
export function ensurePhotoTemplateUploadsDir(): string {
  const dir = path.join(process.cwd(), 'uploads', UPLOADS_DIR_NAME);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Переносит временный файл multer на постоянное место и возвращает публичный путь. */
export async function savePhotoTemplateUpload(tempPath: string, filename: string): Promise<string> {
  const destPath = path.join(ensurePhotoTemplateUploadsDir(), filename);
  try {
    await fs.promises.rename(tempPath, destPath);
  } catch (error) {
    // не оставляем под временным именем то, что не удалось перенести
    await fs.promises.unlink(tempPath).catch(() => undefined);
    throw error;
  }
  return photoTemplateAssetUrl(filename);
}
