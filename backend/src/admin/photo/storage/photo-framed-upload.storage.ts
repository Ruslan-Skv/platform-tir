import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Фото «Наши работы» в рамке шаблона: готовый кадр и оригинал снимка лежат рядом в uploads/photo
 * под именами с общим суффиксом (photo-<время>-<случайный>.jpg и photo-<то же>-orig.jpg).
 * Оригинал нужен, чтобы подогнать кадр повторно. Публичный URL строит сервис — он зависит от API_BASE_URL.
 */

const UPLOADS_DIR_NAME = 'photo';

/** Расширение по имени загруженного файла; допустимость расширения уже проверил fileFilter контроллера. */
export function photoUploadExt(originalname?: string): string {
  const ext = path.extname(originalname ?? '').toLowerCase();
  return ext || '.jpg';
}

/** Синхронно: колбэк `destination` multer — синхронный. */
export function ensurePhotoUploadsDir(): string {
  const dir = path.join(process.cwd(), 'uploads', UPLOADS_DIR_NAME);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Временное имя multer. Случайный суффикс обязателен: два файла одного запроса получают имена за одну миллисекунду. */
export function buildPhotoTempFilename(ext: string): string {
  return `temp-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
}

/** Пара «готовый кадр + оригинал» под именами с общим суффиксом. */
export function buildFramedPhotoFilenames(
  framedOriginalName: string,
  originalOriginalName?: string,
): { framed: string; original: string | null } {
  const stamp = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
  return {
    framed: `photo-${stamp}${photoUploadExt(framedOriginalName)}`,
    original: originalOriginalName
      ? `photo-${stamp}-orig${photoUploadExt(originalOriginalName)}`
      : null,
  };
}

const FRAMED_PHOTO_NAME_RE = /^photo-\d+-[0-9a-f]{12}\.(jpe?g|png|gif|webp)$/;

/**
 * Путь к файлу кадра по его URL — только если имя совпадает с тем, что даёт buildFramedPhotoFilenames
 * (без суффикса -orig). Так через адрес от клиента нельзя удалить ничего, кроме кадра,
 * собранного загрузкой с рамкой. Принимает и полный URL, и путь от корня.
 */
export function framedPhotoPathFromUrl(
  url: string | null | undefined,
  uploadsDir: string,
): string | null {
  if (typeof url !== 'string' || url === '') return null;
  let pathname: string;
  try {
    pathname = new URL(url, 'http://placeholder.invalid').pathname;
  } catch {
    return null;
  }
  const name = pathname.split('/').pop() ?? '';
  if (!FRAMED_PHOTO_NAME_RE.test(name)) return null;
  return path.join(uploadsDir, name);
}
