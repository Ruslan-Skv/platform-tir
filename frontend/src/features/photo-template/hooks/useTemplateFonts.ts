'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import { type AdminPhotoTemplateFont, getPhotoTemplateFonts } from '@/shared/api/admin-photo';

import { PRESET_TEMPLATE_FONTS, toTemplateFont } from '../assets/font-sources';
import type { TemplateFont } from '../lib/photo-template.types';

let uploadedCache: TemplateFont[] | null = null;
let pending: Promise<TemplateFont[]> | null = null;

async function fetchUploadedFonts(): Promise<TemplateFont[]> {
  if (uploadedCache) return uploadedCache;
  if (!pending) {
    pending = getPhotoTemplateFonts()
      .then((fonts: AdminPhotoTemplateFont[]) => {
        uploadedCache = fonts.map(toTemplateFont);
        return uploadedCache;
      })
      .catch((error: unknown) => {
        pending = null;
        throw error;
      });
  }
  return pending;
}

/** Заново читает загруженные шрифты — после добавления или удаления файла. */
export async function refreshUploadedFonts(): Promise<TemplateFont[]> {
  pending = null;
  return fetchUploadedFonts();
}

export interface TemplateFonts {
  /** Все доступные файлы шрифтов: загруженные пользователями и встроенная библиотека */
  files: readonly TemplateFont[];
  /** Только загруженные пользователем — для списка в панели шрифтов */
  uploaded: readonly TemplateFont[];
  status: 'loading' | 'ready' | 'error';
  reload: () => Promise<void>;
}

/** Файлы шрифтов для отрисовки текстовых слоёв; загруженные читаются один раз на вкладку. */
export function useTemplateFonts(): TemplateFonts {
  const [uploaded, setUploaded] = useState<readonly TemplateFont[]>(uploadedCache ?? []);
  const [status, setStatus] = useState<TemplateFonts['status']>(
    uploadedCache ? 'ready' : 'loading'
  );

  useEffect(() => {
    if (uploadedCache) return;
    let cancelled = false;
    fetchUploadedFonts().then(
      (fonts) => {
        if (cancelled) return;
        setUploaded(fonts);
        setStatus('ready');
      },
      () => {
        if (!cancelled) setStatus('error');
      }
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const reload = useCallback(async () => {
    try {
      setUploaded(await refreshUploadedFonts());
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, []);

  return useMemo(
    () => ({ files: [...uploaded, ...PRESET_TEMPLATE_FONTS], uploaded, status, reload }),
    [uploaded, status, reload]
  );
}
