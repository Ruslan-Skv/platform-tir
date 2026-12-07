'use client';

import { useEffect, useMemo, useState } from 'react';

import { loadImageElement } from '@/features/photo-template/lib/images';

import type { LogoOverlay, OverlayItem } from '../model/photo-edit.types';

/** Картинки логотипов по их data: URL — один логотип в серии снимков читается один раз */
const cache = new Map<string, HTMLImageElement | null>();
const CACHE_LIMIT = 60;

function isLogo(overlay: OverlayItem): overlay is LogoOverlay {
  return overlay.type === 'logo';
}

/** Картинки логотипов по id надписи — для сборки кадра вне экрана (экспорт, отправка). */
export async function loadOverlayImagesFor(
  overlays: readonly OverlayItem[]
): Promise<Map<string, HTMLImageElement>> {
  const images = new Map<string, HTMLImageElement>();
  await Promise.all(
    overlays.filter(isLogo).map(async (logo) => {
      if (!cache.has(logo.src)) {
        try {
          cache.set(logo.src, await loadImageElement(logo.src));
        } catch {
          cache.set(logo.src, null);
        }
      }
      const image = cache.get(logo.src);
      if (image) images.set(logo.id, image);
    })
  );
  return images;
}

/** Загруженные картинки логотипов по id надписи; что не загрузилось — отсутствует. */
export function useOverlayImages(
  overlays: readonly OverlayItem[]
): ReadonlyMap<string, HTMLImageElement> {
  const logos = useMemo(() => overlays.filter(isLogo), [overlays]);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const missing = logos.filter((logo) => !cache.has(logo.src));
    if (missing.length === 0) return;
    let cancelled = false;
    if (cache.size + missing.length > CACHE_LIMIT) cache.clear();
    void Promise.all(
      missing.map(async (logo) => {
        try {
          cache.set(logo.src, await loadImageElement(logo.src));
        } catch {
          cache.set(logo.src, null);
        }
      })
    ).then(() => {
      if (!cancelled) setVersion((value) => value + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [logos]);

  return useMemo(() => {
    void version;
    const images = new Map<string, HTMLImageElement>();
    for (const logo of logos) {
      const image = cache.get(logo.src);
      if (image) images.set(logo.id, image);
    }
    return images;
  }, [logos, version]);
}
