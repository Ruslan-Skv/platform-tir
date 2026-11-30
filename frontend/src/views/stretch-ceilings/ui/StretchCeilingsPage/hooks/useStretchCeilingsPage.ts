'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import type { CeilingFabric, StretchCeilingsSectionData } from '@/shared/api/stretch-ceilings';
import { getStretchCeilingsSection } from '@/shared/api/stretch-ceilings';
import { publicUploadUrl } from '@/shared/lib/public-upload-url';

import { DEFAULT_STRETCH_CEILINGS_SECTION } from '../stretch-ceilings-defaults';

export function useStretchCeilingsPage(initialData: StretchCeilingsSectionData | null) {
  const [data, setData] = useState<StretchCeilingsSectionData>(
    initialData ?? DEFAULT_STRETCH_CEILINGS_SECTION
  );

  // Обновление данных на клиенте после SSR (свежесть после правок в админке)
  useEffect(() => {
    let cancelled = false;
    getStretchCeilingsSection()
      .then((fresh) => {
        if (!cancelled) setData(fresh);
      })
      .catch(() => {
        // Бэкенд недоступен — остаёмся на SSR-данных или фолбэке
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const manufacturers = data.manufacturers;

  // Публичная страница показывает только виды полотен (глянец, сатин, матовый),
  // без привязки к производителям
  const fabrics = useMemo(
    () =>
      manufacturers
        .flatMap((manufacturer) => manufacturer.fabrics)
        .sort((a: CeilingFabric, b: CeilingFabric) => a.sortOrder - b.sortOrder),
    [manufacturers]
  );

  const getImageUrl = useCallback((url: string | null | undefined) => publicUploadUrl(url), []);

  return {
    settings: data.settings,
    manufacturers,
    fabrics,
    getImageUrl,
  };
}

export type StretchCeilingsPageModel = ReturnType<typeof useStretchCeilingsPage>;
