'use client';

import {
  type PointerEvent as ReactPointerEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import type { TemplateDocument } from '@/features/photo-template/document/types';
import { buildSnapTargets } from '@/features/photo-template/engine/layer-geometry';
import { renderTemplate } from '@/features/photo-template/engine/render-template';
import type { ReadyTemplate } from '@/features/photo-template/hooks/useReadyTemplate';
import type { TemplateRect } from '@/features/photo-template/lib/photo-template.types';
import type { PhotoFraming } from '@/shared/api/photo';

import type { StageZoom } from '../hooks/usePhotoTemplateEditor';
import styles from './EditorStage.module.css';
import { LayerOutline, type StageGuides } from './LayerOutline';
import { SnapGuides } from './SnapGuides';
import { StageToolbar, type StageToolbarProps } from './StageToolbar';

/** Поля вокруг холста внутри прокручиваемой области */
const STAGE_PADDING_CSS_PX = 24;
/** Масштаб, пока область холста не измерена */
const INITIAL_FIT_SCALE = 0.1;
const NO_GUIDES: StageGuides = { x: [], y: [] };

export interface EditorStageProps {
  ready: ReadyTemplate;
  document: TemplateDocument;
  selectedLayerId: string | null;
  zoom: StageZoom;
  onZoomChange: (zoom: StageZoom) => void;
  snapping: boolean;
  /** Пипетка включена: следующий клик по холсту берёт цвет */
  picking: boolean;
  testPhoto: HTMLImageElement | null;
  testFraming: PhotoFraming | null;
  onSelect: (id: string | null) => void;
  /** Правка слоя во время жеста (положение, размер, поворот) */
  onChangeLayer: (id: string, rect: TemplateRect, rotation: number) => void;
  onCommit: () => void;
  /** Цвет в точке холста, px макета */
  onPickColor: (point: { x: number; y: number }) => void;
  toolbar: Omit<StageToolbarProps, 'zoom' | 'onZoomChange' | 'snapping' | 'picking'>;
}

/** Холст редактора: кадр шаблона на canvas и рамки слоёв над ним. */
export function EditorStage({
  ready,
  document,
  selectedLayerId,
  zoom,
  onZoomChange,
  snapping,
  picking,
  testPhoto,
  testFraming,
  onSelect,
  onChangeLayer,
  onCommit,
  onPickColor,
  toolbar,
}: EditorStageProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [guides, setGuides] = useState<StageGuides>(NO_GUIDES);
  const [paintFailed, setPaintFailed] = useState(false);

  const { width, height } = document.canvas;

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const measure = () => {
      const next = { width: element.clientWidth, height: element.clientHeight };
      setViewport((prev) =>
        prev.width === next.width && prev.height === next.height ? prev : next
      );
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const fitScale =
    viewport.width > 0 && viewport.height > 0
      ? Math.max(
          0.01,
          Math.min(
            (viewport.width - STAGE_PADDING_CSS_PX * 2) / width,
            (viewport.height - STAGE_PADDING_CSS_PX * 2) / height
          )
        )
      : INITIAL_FIT_SCALE;
  /** Экранных пикселей на пиксель макета */
  const displayScale = zoom === 'fit' ? fitScale : zoom;
  // картинку холста крупнее макета не растягиваем: при масштабе 200% её увеличивает CSS
  const bitmapScale = Math.min(
    1,
    displayScale * (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1)
  );

  useLayoutEffect(() => {
    if (ready.status !== 'ready') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      renderTemplate(ready.template, bitmapScale, {
        target: canvas,
        photo: testPhoto,
        framing: testFraming,
        placeholder: !testPhoto,
      });
      setPaintFailed(false);
    } catch {
      setPaintFailed(true);
    }
  }, [ready, bitmapScale, testPhoto, testFraming]);

  const snapTargets = useMemo(
    () => buildSnapTargets(document.canvas, document.layers, selectedLayerId),
    [document, selectedLayerId]
  );
  const outlines = document.layers.filter((layer) => layer.visible && !layer.locked);

  const onOverlayPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (picking) {
      const box = event.currentTarget.getBoundingClientRect();
      onPickColor({
        x: (event.clientX - box.left) / displayScale,
        y: (event.clientY - box.top) / displayScale,
      });
      return;
    }
    // клик по пустому месту (мимо рамок слоёв) снимает выделение
    if (event.target === event.currentTarget) onSelect(null);
  };

  const selected = selectedLayerId
    ? document.layers.find((layer) => layer.id === selectedLayerId)
    : undefined;
  const status = selected
    ? `${selected.name}: x ${Math.round(selected.x)} · y ${Math.round(selected.y)} · ${Math.round(selected.width)} × ${Math.round(selected.height)}${selected.rotation ? ` · ${Math.round(selected.rotation)}°` : ''}`
    : 'Кликните по слою, чтобы выделить. Перетаскивание двигает, ручки растягивают, Shift при растягивании держит пропорции.';
  const waiting = ready.status === 'idle' || ready.status === 'loading';

  return (
    <div className={styles.stage}>
      <StageToolbar
        {...toolbar}
        zoom={zoom}
        onZoomChange={onZoomChange}
        snapping={snapping}
        picking={picking}
      />

      <div ref={scrollRef} className={styles.scroll}>
        <div
          className={styles.board}
          style={{
            width: Math.max(1, Math.round(width * displayScale)),
            height: Math.max(1, Math.round(height * displayScale)),
          }}
        >
          <canvas ref={canvasRef} className={styles.canvas} />

          <div
            className={[styles.overlay, picking ? styles.picking : ''].filter(Boolean).join(' ')}
            onPointerDown={onOverlayPointerDown}
          >
            {!picking &&
              outlines.map((layer) => (
                <LayerOutline
                  key={layer.id}
                  layer={layer}
                  canvas={document.canvas}
                  scale={displayScale}
                  selected={layer.id === selectedLayerId}
                  snapping={snapping}
                  snapTargets={snapTargets}
                  interactive={!picking}
                  onSelect={() => onSelect(layer.id)}
                  onChange={(rect, rotation) => onChangeLayer(layer.id, rect, rotation)}
                  onCommit={onCommit}
                  onGuides={setGuides}
                />
              ))}
            <SnapGuides guides={guides} canvas={document.canvas} />
          </div>

          {waiting && <span className={styles.waiting}>Подготовка шаблона…</span>}
          {(paintFailed || ready.status === 'error') && (
            <div className={styles.error} role="alert">
              {ready.status === 'error' ? ready.message : 'Не удалось отрисовать шаблон'}
            </div>
          )}
        </div>
      </div>

      <p className={styles.status}>{status}</p>
    </div>
  );
}
