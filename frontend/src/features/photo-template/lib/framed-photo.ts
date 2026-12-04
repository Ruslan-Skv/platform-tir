import type { PhotoFraming } from '@/shared/api/photo';

/** Кадр выше, чем шире (вертикальная рамка 3:4) — плитке нужна вертикальная пропорция. */
export function isPortraitFraming(framing: PhotoFraming | null | undefined): boolean {
  return framing != null && framing.width > 0 && framing.height > framing.width;
}

/**
 * Есть ли у объекта фото в вертикальной рамке. Пропорцию задаёт первое фото в рамке:
 * старые фото без рамки рисуются как раньше (4:3).
 */
export function hasPortraitFramedPhoto(
  photos: ReadonlyArray<{ framing?: PhotoFraming | null }>
): boolean {
  return photos.some((photo) => isPortraitFraming(photo.framing));
}
