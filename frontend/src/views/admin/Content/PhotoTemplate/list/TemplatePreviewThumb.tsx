'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import { templateCanvasSize } from '@/features/photo-template/document/dispatch';
import { renderTemplate } from '@/features/photo-template/engine/render-template';
import { useReadyTemplate } from '@/features/photo-template/hooks/useReadyTemplate';
import { useTemplateFonts } from '@/features/photo-template/hooks/useTemplateFonts';

import styles from './TemplatePreviewThumb.module.css';

/** Ширина картинки превью в пикселях: хватает для чёткости на карточке с плотным экраном. */
const THUMB_BITMAP_WIDTH = 600;

export interface TemplatePreviewThumbProps {
  /** Документ шаблона любого формата */
  document: unknown;
  className?: string;
}

/** Превью шаблона: документ отрисовывается на canvas, на месте снимка — заглушка. */
export function TemplatePreviewThumb({ document, className }: TemplatePreviewThumbProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { files } = useTemplateFonts();
  const source = useMemo(() => ({ id: null, name: '', document }), [document]);
  const ready = useReadyTemplate(source, files);
  const [failed, setFailed] = useState(false);

  // размер берём у готового шаблона, а не у документа: пока новая версия грузится, рисуется прежняя
  const size = ready.status === 'ready' ? templateCanvasSize(ready.template.config) : null;

  useEffect(() => {
    if (ready.status !== 'ready' || !size) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      renderTemplate(ready.template, THUMB_BITMAP_WIDTH / size.width, {
        target: canvas,
        placeholder: true,
      });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [ready, size]);

  const aspect = size ? `${size.width} / ${size.height}` : '3 / 4';
  const unavailable = failed || ready.status === 'error';

  return (
    <div
      className={[styles.thumb, className].filter(Boolean).join(' ')}
      style={{ aspectRatio: aspect }}
    >
      <canvas ref={canvasRef} className={styles.canvas} aria-hidden />
      {unavailable && <span className={styles.failed}>Превью недоступно</span>}
    </div>
  );
}
