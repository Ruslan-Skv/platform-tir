'use client';

import { useCallback, useEffect, useState } from 'react';

import {
  type ReadyPhotoTemplate,
  fetchPhotoTemplateConfig,
  loadPhotoTemplate,
} from '../lib/load-template';

export type ReadyPhotoTemplateState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; template: ReadyPhotoTemplate }
  | { status: 'error'; message: string };

export function toErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

async function loadReadyPhotoTemplate(): Promise<ReadyPhotoTemplate> {
  return loadPhotoTemplate(await fetchPhotoTemplateConfig());
}

/** Конфиг и файлы шаблона рамки: PNG, картинки зон, шрифты. enabled=false — не загружать. */
export function useReadyPhotoTemplate(enabled = true) {
  const [state, setState] = useState<ReadyPhotoTemplateState>(
    enabled ? { status: 'loading' } : { status: 'idle' }
  );
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => {
    if (!enabled) {
      setState({ status: 'idle' });
      return;
    }
    let cancelled = false;
    setState({ status: 'loading' });
    loadReadyPhotoTemplate().then(
      (template) => {
        if (!cancelled) setState({ status: 'ready', template });
      },
      (error: unknown) => {
        if (!cancelled) {
          setState({
            status: 'error',
            message: toErrorMessage(error, 'Не удалось загрузить шаблон рамки'),
          });
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [enabled, attempt]);

  return { ...state, reload };
}
