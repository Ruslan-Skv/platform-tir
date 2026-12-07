'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  type AnyTemplateDocument,
  normalizeAnyDocument,
  templateCanvasSize,
  templatePhotoArea,
} from '../document/dispatch';
import { type AnyReadyTemplate, loadAnyTemplate } from '../lib/load-template';
import type { TemplateFont } from '../lib/photo-template.types';

export type ReadyTemplateState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; template: AnyReadyTemplate }
  | { status: 'error'; message: string };

export function toErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** Откуда берётся шаблон: сохранённый в библиотеке (id) или встроенная преднастройка (id null). */
export interface TemplateSource {
  id: string | null;
  name: string;
  document: unknown;
}

export interface TemplateGeometry {
  width: number;
  height: number;
  x: number;
  y: number;
}

export type ReadyTemplate = ReadyTemplateState & {
  /** Размер холста в единицах макета; null, пока шаблон не выбран или не разобран */
  canvasSize: { width: number; height: number } | null;
  /** Прямоугольник места под фото в единицах макета */
  photoArea: TemplateGeometry | null;
  reload: () => void;
};

function geometryOf(rect: {
  x: number;
  y: number;
  width: number;
  height: number;
}): TemplateGeometry {
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
}

/**
 * Шаблон, готовый к отрисовке: документ любого формата плюс его картинки и шрифты.
 * null вместо источника — шаблон не выбран («без рамки»).
 */
export function useReadyTemplate(
  source: TemplateSource | null,
  fontFiles: readonly TemplateFont[] = []
): ReadyTemplate {
  const [state, setState] = useState<ReadyTemplateState>({ status: 'idle' });
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt((value) => value + 1), []);

  // источник сравниваем по содержимому: тот же документ от нового объекта перезагружать не нужно
  const sourceKey = source ? `${source.id ?? ''}|${JSON.stringify(source.document)}` : '';
  const fontsKey = fontFiles.map((font) => font.id).join('|');

  const parsedRef = useRef<{ key: string; document: AnyTemplateDocument | null }>({
    key: '',
    document: null,
  });
  if (parsedRef.current.key !== sourceKey) {
    parsedRef.current = {
      key: sourceKey,
      document: source ? normalizeAnyDocument(source.document) : null,
    };
  }
  const document = parsedRef.current.document;

  const loadRef = useRef<() => void>(() => {});
  loadRef.current = () => {
    if (!source) {
      setState({ status: 'idle' });
      return;
    }
    if (!document) {
      setState({ status: 'error', message: 'Шаблон повреждён или записан в неизвестном формате' });
      return;
    }
    let cancelled = false;
    // пока готовится новая версия документа, на холсте остаётся прежняя — без мигания
    setState((prev) => (prev.status === 'ready' ? prev : { status: 'loading' }));
    loadAnyTemplate(document, fontFiles).then(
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
  };

  useEffect(() => loadRef.current(), [sourceKey, fontsKey, attempt]);

  return useMemo(
    () => ({
      ...state,
      canvasSize: document ? templateCanvasSize(document) : null,
      photoArea: document ? geometryOf(templatePhotoArea(document)) : null,
      reload,
    }),
    [state, document, reload]
  );
}
