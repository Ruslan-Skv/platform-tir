'use client';

import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import type { PhotoFraming } from '@/shared/api/photo';
import { Modal } from '@/shared/ui/Modal/Modal';

import { normalizeAnyDocument, templateCanvasSize, templateDefaultFit } from '../document/dispatch';
import { toErrorMessage, useReadyTemplate } from '../hooks/useReadyTemplate';
import { useTemplateFonts } from '../hooks/useTemplateFonts';
import { renderFramePreview } from '../lib/frame-photo';
import { defaultFraming, moveFraming, zoomFraming } from '../lib/framing';
import { loadImageElement } from '../lib/images';
import type { AnyReadyTemplate } from '../lib/load-template';
import styles from './FramePhotoDialog.module.css';

/** Высота превью в CSS-пикселях; растровая плотность — до 2x, чтобы рамка была чёткой. */
const PREVIEW_HEIGHT = 640;
const MAX_PREVIEW_DPR = 2;
const MAX_ZOOM = 6;

/** Шаблон, который можно выбрать в диалоге: сохранённый или встроенная преднастройка (id null). */
export interface FrameTemplateOption {
  id: string | null;
  name: string;
  document: unknown;
}

/** Результат подгонки: кадр и шаблон, по которому он собран. */
export interface FrameApplyInput {
  framing: PhotoFraming;
  template: AnyReadyTemplate;
  templateId: string | null;
}

export interface FramePhotoDialogProps {
  isOpen: boolean;
  onClose: () => void;
  /** Шаблоны для выбора — только доступные для вставки */
  templates: readonly FrameTemplateOption[];
  /** Шаблон, в который фото было вставлено; null или не найден в списке — предложим другой */
  initialTemplateId?: string | null;
  /** Оригинал снимка в полном разрешении — по нему собирается итоговый кадр */
  photoSrc: string;
  /** Уменьшенная копия для превью (серверный `?w=`); если нет — тот же оригинал */
  previewSrc?: string | null;
  initialFraming: PhotoFraming;
  /** Вызывается с новым кадром; диалог закрывается, когда промис разрешится */
  onApply: (input: FrameApplyInput) => Promise<void> | void;
  title?: string;
}

interface DragState {
  pointerId: number;
  x: number;
  y: number;
}

/**
 * Подгонка снимка в рамке: перетаскивание, масштаб, «заполнить / вписать».
 * Шаблон можно сменить прямо здесь — кадр пересоберётся выбранным шаблоном.
 */
export function FramePhotoDialog({
  isOpen,
  onClose,
  templates,
  initialTemplateId,
  photoSrc,
  previewSrc,
  initialFraming,
  onApply,
  title = 'Подгонка кадра',
}: FramePhotoDialogProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [framing, setFraming] = useState<PhotoFraming>(initialFraming);
  const [preview, setPreview] = useState<HTMLImageElement | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<DragState | null>(null);

  const findTemplate = (id: string | null | undefined) =>
    templates.find((item) => item.id === id) ?? null;
  const selected = findTemplate(selectedId);
  const initialMissing =
    initialTemplateId != null && initialTemplateId !== '' && !findTemplate(initialTemplateId);

  const source = useMemo(
    () => (selected ? { id: selected.id, name: selected.name, document: selected.document } : null),
    [selected]
  );
  const fonts = useTemplateFonts();
  const ready = useReadyTemplate(source, fonts.files);
  const area = ready.photoArea;
  const { width, height } = ready.canvasSize ?? { width: 0, height: 0 };

  // при каждом открытии — заново: шаблон фото (или первый доступный), кадр из сохранённого состояния
  useEffect(() => {
    if (!isOpen) return;
    const initial = templates.find((item) => item.id === initialTemplateId) ?? templates[0] ?? null;
    setSelectedId(initial?.id ?? null);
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
  }, [isOpen, photoSrc, previewSrc, initialFraming, initialTemplateId, templates]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !preview || ready.status !== 'ready') return;
    const ratio =
      typeof window === 'undefined' ? 1 : Math.min(MAX_PREVIEW_DPR, window.devicePixelRatio || 1);
    renderFramePreview(
      { template: ready.template, photo: preview, framing },
      { target: canvas, maxHeight: PREVIEW_HEIGHT * ratio }
    );
  }, [preview, framing, ready]);

  // колесо мыши: масштаб; листание страницы над холстом блокируем
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !preview || !area) return;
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

  /** Другой шаблон: у него своё место под фото и «снимок по умолчанию» — кадр начинаем заново. */
  const selectTemplate = (id: string | null) => {
    setSelectedId(id);
    const document = normalizeAnyDocument(findTemplate(id)?.document);
    if (!document) return;
    const size = templateCanvasSize(document);
    setFraming(defaultFraming(size.width, size.height, templateDefaultFit(document)));
  };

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
      !area ||
      canvas.clientWidth === 0 ||
      width === 0
    ) {
      return;
    }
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
    if (ready.status !== 'ready') return;
    setApplying(true);
    setApplyError(null);
    try {
      await onApply({ framing, template: ready.template, templateId: selectedId });
      onClose();
    } catch (error) {
      setApplyError(toErrorMessage(error, 'Не удалось сохранить кадр'));
    } finally {
      setApplying(false);
    }
  };

  const reset = (fit: PhotoFraming['fit']) => setFraming(defaultFraming(width, height, fit));
  const canWork = Boolean(preview) && ready.status === 'ready';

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
          {!previewError && ready.status !== 'ready' && (
            <div className={styles.stageMessage}>
              {templates.length === 0
                ? 'Нет доступных шаблонов — закройте окно и обновите страницу'
                : ready.status === 'error'
                  ? ready.message
                  : 'Загрузка шаблона…'}
            </div>
          )}
        </div>

        <div className={styles.controls}>
          {initialMissing && (
            <p className={styles.notice}>
              Шаблон, в который было вставлено это фото, больше недоступен. Выберите другой — кадр
              пересоберётся заново.
            </p>
          )}

          {templates.length > 0 && (
            <label
              className={styles.field}
              title="Шаблон, по которому пересоберётся кадр. У другого шаблона своё место под фото — положение снимка начнётся заново"
            >
              <span className={styles.fieldLabel}>Шаблон рамки</span>
              <select
                className={styles.select}
                title="Шаблон, по которому пересоберётся кадр. У другого шаблона своё место под фото — положение снимка начнётся заново"
                value={selectedId ?? ''}
                onChange={(event) => selectTemplate(event.target.value || null)}
              >
                {templates.map((item, index) => (
                  <option key={item.id ?? `builtin-${index}`} value={item.id ?? ''}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <p className={styles.hint}>
            Тяните фото мышью, чтобы выбрать участок. Масштаб — колесом или ползунком.
          </p>

          <label
            className={styles.field}
            title="Масштаб снимка: тяните ползунок или крутите колесо мыши над фото"
          >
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
              disabled={!canWork}
              onChange={(event) =>
                setFraming((prev) =>
                  zoomFraming(
                    prev,
                    area ?? { x: 0, y: 0, width, height },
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
              title="Снимок заполнит место под фото целиком, лишнее обрежется"
              onClick={() => reset('cover')}
              disabled={!canWork}
            >
              Заполнить
            </button>
            <button
              type="button"
              className={`${styles.button} ${framing.fit === 'contain' ? styles.buttonActive : ''}`}
              title="Снимок встанет целиком, свободное место закрасится фоном"
              onClick={() => reset('contain')}
              disabled={!canWork}
            >
              Вписать
            </button>
          </div>

          <div className={styles.actions}>
            <button
              type="button"
              className={styles.primaryButton}
              title="Собрать кадр заново по выбранному шаблону и сохранить"
              onClick={() => void handleApply()}
              disabled={!canWork || applying}
            >
              {applying ? 'Сохранение…' : 'Применить'}
            </button>
            <button
              type="button"
              className={styles.button}
              title="Закрыть окно, не меняя кадр"
              onClick={onClose}
              disabled={applying}
            >
              Отмена
            </button>
          </div>

          {applyError && <p className={styles.error}>{applyError}</p>}
        </div>
      </div>
    </Modal>
  );
}
