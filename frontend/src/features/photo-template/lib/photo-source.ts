/**
 * Чем может быть снимок, вставляемый в рамку: загруженная картинка, готовый canvas
 * (например, обработанный в редакторе фото) или bitmap.
 */
export type PhotoSource = HTMLImageElement | HTMLCanvasElement | ImageBitmap;

export interface PhotoSourceSize {
  width: number;
  height: number;
}

/** Размеры снимка в его пикселях: у картинки — после разворота по EXIF. */
export function photoSourceSize(source: PhotoSource): PhotoSourceSize {
  return 'naturalWidth' in source
    ? { width: source.naturalWidth, height: source.naturalHeight }
    : { width: source.width, height: source.height };
}
