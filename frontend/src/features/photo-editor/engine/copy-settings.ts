import type { PhotoEdit } from '../model/photo-edit.types';
import {
  type Size,
  fitCropAspect,
  photoGeometry,
  rectAspect,
  rectFromRelative,
  rectToRelative,
} from './geometry';

/** Что переносится на остальные снимки серии */
export interface SeriesCopyOptions {
  /** Тон, резкость и виньетка */
  tone: boolean;
  /** Формат кадра — пропорциями */
  crop: boolean;
  /** Надписи и логотипы */
  overlays: boolean;
}

export const DEFAULT_SERIES_COPY: SeriesCopyOptions = {
  tone: true,
  crop: false,
  overlays: false,
};

function covers(
  bounds: { x: number; y: number; width: number; height: number },
  rect: ReturnType<typeof fitCropAspect>
): boolean {
  return (
    Math.abs(rect.x - bounds.x) < 0.01 &&
    Math.abs(rect.y - bounds.y) < 0.01 &&
    Math.abs(rect.width - bounds.width) < 0.01 &&
    Math.abs(rect.height - bounds.height) < 0.01
  );
}

/**
 * Переносит на другой снимок серии то, что обычно должно быть одинаковым на всех фото.
 * Формат кадра переносится пропорциями: на каждом снимке кадр вписывается в его автокадр.
 * Размытие, поворот и выравнивание не переносятся — они зависят от конкретного снимка.
 */
export function copySeriesSettings(
  target: PhotoEdit,
  source: PhotoEdit,
  options: SeriesCopyOptions,
  sizes: { target: Size; source: Size }
): PhotoEdit {
  if (!options.tone && !options.crop && !options.overlays) return target;

  let crop = target.crop;
  if (options.crop) {
    crop = null;
    if (source.crop) {
      const sourceGeometry = photoGeometry(sizes.source, source);
      const sourceCrop = rectFromRelative(sourceGeometry.crop, sourceGeometry.straightened);
      const geometry = photoGeometry(sizes.target, { ...target, crop: null });
      const bounds = rectFromRelative(geometry.inner, geometry.straightened);
      const fitted = fitCropAspect(bounds, rectAspect(sourceCrop));
      crop = covers(bounds, fitted) ? null : rectToRelative(fitted, geometry.straightened);
    }
  }

  return {
    ...target,
    tone: options.tone ? source.tone : target.tone,
    sharpen: options.tone ? source.sharpen : target.sharpen,
    vignette: options.tone ? source.vignette : target.vignette,
    crop,
    overlays: options.overlays ? source.overlays : target.overlays,
  };
}
