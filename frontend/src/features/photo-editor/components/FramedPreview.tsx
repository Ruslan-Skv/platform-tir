'use client';

import { useLayoutEffect, useRef, useState } from 'react';

import { templateDefaultFit } from '@/features/photo-template/document/dispatch';
import { renderTemplate } from '@/features/photo-template/engine/render-template';
import {
  type ReadyTemplate,
  type TemplateSource,
  useReadyTemplate,
} from '@/features/photo-template/hooks/useReadyTemplate';
import { useTemplateFonts } from '@/features/photo-template/hooks/useTemplateFonts';
import { defaultFraming } from '@/features/photo-template/lib/framing';
import { bitmapScaleFor } from '@/features/photo-template/lib/stage-zoom';

import type { Size } from '../engine/geometry';
import styles from './FramedPreview.module.css';

/** Рамка, в которую можно вставить снимок: сохранённый шаблон и его документ */
export type PhotoFrameSource = TemplateSource & {
  /** Основной шаблон — подставляется по умолчанию */
  isDefault?: boolean;
};

interface FramedPictureProps {
  ready: ReadyTemplate;
  photo: HTMLCanvasElement | null;
  /** Размер готового кадра — им задаётся положение снимка в рамке */
  photoSize: Size;
  /** Экранных пикселей на пиксель макета */
  scale: number;
  /** Номер сборки снимка: изменился — кадр в рамке пересобирается */
  version: number;
}

/** Кадр в рамке на canvas: обработанный снимок под макетом шаблона. */
function FramedPicture({ ready, photo, photoSize, scale, version }: FramedPictureProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [paintFailed, setPaintFailed] = useState(false);
  // картинку крупнее макета не растягиваем: при масштабе 200% её увеличивает CSS
  const bitmapScale = bitmapScaleFor(
    scale,
    typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1
  );

  useLayoutEffect(() => {
    if (ready.status !== 'ready' || !photo) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const document = ready.template.config;
      renderTemplate(ready.template, bitmapScale, {
        target: canvas,
        photo,
        framing: defaultFraming(photoSize.width, photoSize.height, templateDefaultFit(document)),
      });
      setPaintFailed(false);
    } catch {
      setPaintFailed(true);
    }
  }, [ready, photo, photoSize, bitmapScale, version]);

  return (
    <>
      <canvas ref={canvasRef} className={styles.canvas} />
      {(paintFailed || ready.status === 'error') && (
        <div className={styles.error} role="alert">
          {ready.status === 'error' ? ready.message : 'Не удалось собрать кадр в рамке'}
        </div>
      )}
    </>
  );
}

export interface FramedPreviewProps {
  frame: PhotoFrameSource;
  /** Обработанный снимок — готовый canvas превью */
  photo: HTMLCanvasElement | null;
  photoSize: Size;
  scale: number;
  version: number;
}

/** Превью «В рамке»: снимок в выбранном шаблоне, как он уйдёт в проект. */
export function FramedPreview({ frame, photo, photoSize, scale, version }: FramedPreviewProps) {
  const fonts = useTemplateFonts();
  const ready = useReadyTemplate(frame, fonts.files);

  return (
    <>
      {ready.status === 'ready' ? (
        <FramedPicture
          ready={ready}
          photo={photo}
          photoSize={photoSize}
          scale={scale}
          version={version}
        />
      ) : (
        <canvas className={styles.canvas} />
      )}
      {ready.status !== 'ready' && (
        <span
          className={ready.status === 'error' ? styles.error : styles.note}
          role={ready.status === 'error' ? 'alert' : undefined}
        >
          {ready.status === 'error' ? ready.message : 'Подготовка рамки…'}
        </span>
      )}
    </>
  );
}
