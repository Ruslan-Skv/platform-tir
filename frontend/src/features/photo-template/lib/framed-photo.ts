import type { PhotoFraming } from '@/shared/api/photo';

/** Форма готового кадра по его пропорции: вертикальная 3:4, квадрат, горизонтальная 4:3, история 9:16. */
export type FramedTileShape = 'portrait' | 'square' | 'landscape' | 'tall';

/** Кадр выше, чем шире (вертикальная рамка 3:4) — плитке нужна вертикальная пропорция. */
export function isPortraitFraming(framing: PhotoFraming | null | undefined): boolean {
  return framing != null && framing.width > 0 && framing.height > framing.width;
}

/** Форма плитки по размеру готового кадра; null — рамки нет и рисуем как обычно. */
export function framedTileShape(framing: PhotoFraming | null | undefined): FramedTileShape | null {
  if (!framing || !(framing.width > 0) || !(framing.height > 0)) return null;
  const ratio = framing.width / framing.height;
  // 9:16 = 0.5625, 2:3 = 0.667, 3:4 = 0.75, 1:1, 4:3 = 1.333
  if (ratio < 0.66) return 'tall';
  if (ratio < 0.97) return 'portrait';
  if (ratio <= 1.03) return 'square';
  return 'landscape';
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

/** Форма плиток объекта — по первому фото в рамке; null — фото без рамки, обычная раскладка. */
export function projectTileShape(
  photos: ReadonlyArray<{ framing?: PhotoFraming | null }>
): FramedTileShape | null {
  const framed = photos.find((photo) => photo.framing != null);
  return framed ? framedTileShape(framed.framing) : null;
}
