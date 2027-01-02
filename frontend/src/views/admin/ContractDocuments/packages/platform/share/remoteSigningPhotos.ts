import { SIGNING_PHOTO_MAX_FILES } from '@/shared/api/contract-documents/admin-contract-document-signing';

/** Фотоотчёт к акту в форме отправки на ЭП: файл + превью (object URL). */
export type RemoteSigningPhoto = {
  id: string;
  file: File;
  previewUrl: string;
};

export const SIGNING_PHOTO_MAX_BYTES = 15 * 1024 * 1024;

const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
/** Пустой mimetype (редкие ОС/браузеры) — доверяем расширению. */
const ACCEPTED_EXTENSION = /\.(jpe?g|png|webp)$/i;

export type SigningPhotoPick = {
  accepted: File[];
  /** Почему часть файлов не добавлена (null — всё добавлено). */
  error: string | null;
};

/** Браузер показывает JPEG/PNG/WebP; HEIC с iPhone нужен сохранить как JPEG. */
export function isSupportedSigningPhoto(file: File): boolean {
  return ACCEPTED_TYPES.has(file.type) || (file.type === '' && ACCEPTED_EXTENSION.test(file.name));
}

/**
 * Предварительный отбор снимков (формат, размер, лимит числа) — чтобы не грузить
 * заведомо лишнее. Сервер проверит формат ещё раз по содержимому файла.
 */
export function pickSigningPhotos(
  files: File[],
  existingCount: number,
  limit = SIGNING_PHOTO_MAX_FILES
): SigningPhotoPick {
  const accepted: File[] = [];
  const problems: string[] = [];
  let overflow = false;
  for (const file of files) {
    const name = file.name || 'файл';
    if (!isSupportedSigningPhoto(file)) {
      problems.push(`${name}: только JPEG, PNG или WebP (HEIC с iPhone сохраните как JPEG)`);
      continue;
    }
    if (file.size > SIGNING_PHOTO_MAX_BYTES) {
      problems.push(`${name}: больше 15 МБ`);
      continue;
    }
    if (existingCount + accepted.length >= limit) {
      overflow = true;
      break;
    }
    accepted.push(file);
  }
  if (overflow) problems.push(`к акту — не более ${limit} фотографий`);
  return { accepted, error: problems.length ? problems.join('; ') : null };
}
