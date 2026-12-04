'use client';

import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';

import type { PhotoFraming } from '@/shared/api/photo';
import { Modal } from '@/shared/ui/Modal/Modal';

import { toErrorMessage } from '../hooks/useReadyPhotoTemplate';
import { renderFramePreview } from '../lib/frame-photo';
import { defaultFraming, moveFraming, zoomFraming } from '../lib/framing';
import { loadImageElement } from '../lib/images';
import type { ReadyPhotoTemplate } from '../lib/load-template';
import { photoArea } from '../lib/render';
import styles from './FramePhotoDialog.module.css';

/** Высота превью в CSS-пикселях; растровая плотность — до 2x, чтобы рамка была чёткой. */
const PREVIEW_HEIGHT = 640;
const MAX_PREVIEW_DPR = 2;
const MAX_ZOOM = 6;

export interface FramePhotoDialogProps {
  isOpen: boolean;
  onClose: () => void;
  template: ReadyPhotoTemplate;
  /** Оригинал снимка в полном разрешении — по нему собирается итоговый кадр */
  photoSrc: string;
  /** Уменьшенная копия для превью (серверный `?w=`); если нет — тот же оригинал */
  previewSrc?: string | null;
  initialFraming: PhotoFraming;
  /** Вызывается с новым кадром; диалог закрывается, когда промис разрешится */
  onApply: (framing: PhotoFraming) => Promise<void> | void;
  title?: string;
}

interface DragState {
  pointerId: number;
  x: number;
  y: number;
}

/** Подгонка снимка в окне шаблона: перетаскивание, масштаб, «заполнить / вписать». */
export function FramePhotoDialog({
  isOpen,
  onClose,
  template,
  photoSrc,
  previewSrc,
  initialFraming,
  onApply,
  title = 'Подгонка кадра',
}: FramePhotoDialogProps) {
  const [framing, setFraming] = useState<PhotoFraming>(initialFraming);
  const [preview, setPreview] = useState<HTMLImageElement | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<DragState | null>(null);

  const { width, height } = template.config.image;
  const area = photoArea(template.config);

  // при каждом открытии — заново: кадр из сохранённого состояния, свежее превью
  useEffect(() => {
    if (!isOpen) return;
    setFraming(initialFraming);
    setApplyError(null);
    setPreview(null);
    setPreviewError(null);
    let cancelled = false;
    loadImageElement(previewSrc || photoSrc).then(
      (image) => {
        if (!cancelled) setPreview(image);
      },
      (error: unknown) => {
        if (!cancelled)
          setPreviewError(toErrorMessage(error, 'Не удалось загрузить оригинал фото'));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [isOpen, photoSrc, previewSrc, initialFraming]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !preview) return;
    const ratio =
      typeof window === 'undefined' ? 1 : Math.min(MAX_PREVIEW_DPR, window.devicePixelRatio || 1);
    renderFramePreview(
      { template, photo: preview, framing },
      { target: canvas, maxHeight: PREVIEW_HEIGHT * ratio }
    );
  }, [preview, framing, template]);

  // колесо мыши: масштаб; листание страницы над холстом блокируем
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !preview) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setFraming((prev) => {
        const factor = event.deltaY > 0 ? 0.92 : 1.08;
        return zoomFraming(
          prev,
          area,
          preview.naturalWidth,
          preview.naturalHeight,
          Math.min(MAX_ZOOM, Math.max(1, prev.zoom * factor))
        );
      });
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [preview, area]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!preview) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    const canvas = canvasRef.current;
    if (
      !drag ||
      drag.pointerId !== event.pointerId ||
      !canvas ||
      !preview ||
      canvas.clientWidth === 0
    )
      return;
    // пиксели макета в одном CSS-пикселе холста
    const unit = width / canvas.clientWidth;
    const dx = (event.clientX - drag.x) * unit;
    const dy = (event.clientY - drag.y) * unit;
    drag.x = event.clientX;
    drag.y = event.clientY;
    setFraming((prev) =>
      moveFraming(prev, area, preview.naturalWidth, preview.naturalHeight, dx, dy)
    );
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
  };

  const handleApply = async () => {
    setApplying(true);
    setApplyError(null);
    try {
      await onApply(framing);
      onClose();
    } catch (error) {
      setApplyError(toErrorMessage(error, 'Не удалось сохранить кадр'));
    } finally {
      setApplying(false);
    }
  };

  const reset = (fit: PhotoFraming['fit']) => setFraming(defaultFraming(width, height, fit));

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} size="lg">
      <div className={styles.layout}>
        <div className={styles.stage}>
          {preview ? (
            <canvas
              ref={canvasRef}
              className={styles.canvas}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              aria-label="Фото в рамке шаблона"
            />
          ) : (
            <div className={styles.stageMessage}>{previewError ?? 'Загрузка фото…'}</div>
          )}
        </div>

        <div className={styles.controls}>
          <p className={styles.hint}>
            Тяните фото мышью, чтобы выбрать участок. Масштаб — колесом или ползунком.
          </p>

          <label className={styles.field}>
            <span className={styles.fieldLabel}>
              Масштаб: +{Math.round((framing.zoom - 1) * 100)}%
            </span>
            <input
              className={styles.range}
              type="range"
              min={1}
              max={MAX_ZOOM}
              step={0.01}
              value={framing.zoom}
              disabled={!preview}
              onChange={(event) =>
                setFraming((prev) =>
                  zoomFraming(
                    prev,
                    area,
                    preview?.naturalWidth ?? 1,
                    preview?.naturalHeight ?? 1,
                    Number(event.target.value)
                  )
                )
              }
            />
          </label>

          <div className={styles.buttonRow}>
            <button
              type="button"
              className={`${styles.button} ${framing.fit === 'cover' ? styles.buttonActive : ''}`}
              onClick={() => reset('cover')}
              disabled={!preview}
            >
              Заполнить
            </button>
            <button
              type="button"
              className={`${styles.button} ${framing.fit === 'contain' ? styles.buttonActive : ''}`}
              onClick={() => reset('contain')}
              disabled={!preview}
            >
              Вписать
            </button>
          </div>

          <div className={styles.actions}>
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => void handleApply()}
              disabled={!preview || applying}
            >
              {applying ? 'Сохранение…' : 'Применить'}
            </button>
            <button type="button" className={styles.button} onClick={onClose} disabled={applying}>
              Отмена
            </button>
          </div>

          {applyError && <p className={styles.error}>{applyError}</p>}
        </div>
      </div>
    </Modal>
  );
}
