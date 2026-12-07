'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import { photoGeometry } from '../engine/geometry';
import { PREVIEW_MAX_SIDE } from '../engine/load-photo';
import { ensureOverlayFonts } from '../engine/overlays';
import { type PhotoRenderMode, renderPhoto } from '../engine/process-photo';
import type { ToneLevels } from '../engine/tone';
import type { PhotoEdit } from '../model/photo-edit.types';
import type { EditorPhoto } from './usePhotoEditor';

/** Во время жеста кадр собирается таким маленьким — успевает за каждый шаг ползунка */
const FAST_SIDE = 640;

export interface ProcessedPreview {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  /** Размер полного кадра превью, px — задаёт величину доски и не меняется во время жеста */
  size: { width: number; height: number };
  /** Автоматические уровни, рассчитанные по снимку */
  autoLevels: ToneLevels | null;
  error: string | null;
  /** Номер сборки: изменился — на canvas новый кадр (например, его нужно вставить в рамку) */
  version: number;
}

const NO_SIZE = { width: 0, height: 0 };

/**
 * Собирает превью обработанного снимка в canvas на экране.
 * Во время жеста (fast) — уменьшенное и быстрое, после отпускания — полное;
 * доска при этом сохраняет размер полного кадра, картинка просто становится грубее.
 */
export function useProcessedPreview(
  photo: EditorPhoto | null,
  edit: PhotoEdit | null,
  mode: PhotoRenderMode,
  fast: boolean,
  images: ReadonlyMap<string, ImageBitmap | HTMLImageElement>
): ProcessedPreview {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [autoLevels, setAutoLevels] = useState<ToneLevels | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const size = useMemo(() => {
    if (!photo || !edit) return NO_SIZE;
    const geometry = photoGeometry(
      { width: photo.preview.naturalWidth, height: photo.preview.naturalHeight },
      edit
    );
    const frame = mode === 'straightened' ? geometry.straightened : geometry.frame;
    return {
      width: Math.max(1, Math.round(frame.width)),
      height: Math.max(1, Math.round(frame.height)),
    };
  }, [photo, edit, mode]);

  const fullSide = Math.max(size.width, size.height);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !photo || !edit) {
      setAutoLevels(null);
      return;
    }
    let cancelled = false;
    void ensureOverlayFonts(edit.overlays)
      .then(() => {
        if (cancelled) return null;
        return renderPhoto(photo.preview, edit, {
          mode,
          maxSide: fast ? Math.min(FAST_SIDE, fullSide) : Math.min(PREVIEW_MAX_SIDE, fullSide),
          target: canvas,
          images,
        });
      })
      .then((rendered) => {
        if (cancelled || !rendered) return;
        setError(null);
        setAutoLevels((previous) =>
          previous?.black === rendered.autoLevels?.black &&
          previous?.white === rendered.autoLevels?.white
            ? previous
            : rendered.autoLevels
        );
        setVersion((value) => value + 1);
      })
      .catch(() => {
        if (!cancelled) setError('Не удалось обработать снимок в этом браузере');
      });
    return () => {
      cancelled = true;
    };
  }, [photo, edit, mode, fast, images, fullSide]);

  return { canvasRef, size, autoLevels, error, version };
}
