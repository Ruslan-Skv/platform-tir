'use client';

import {
  type PointerEvent as ReactPointerEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  CanvasStage,
  type StagePoint,
} from '@/features/photo-template/components/stage/CanvasStage';
import { ZoomControl } from '@/features/photo-template/components/stage/ZoomControl';
import type { TemplateDocument } from '@/features/photo-template/document/types';
import { buildSnapTargets } from '@/features/photo-template/engine/layer-geometry';
import { renderTemplate } from '@/features/photo-template/engine/render-template';
import type { ReadyTemplate } from '@/features/photo-template/hooks/useReadyTemplate';
import type { TemplateRect } from '@/features/photo-template/lib/photo-template.types';
import { type StageZoom, bitmapScaleFor } from '@/features/photo-template/lib/stage-zoom';
import type { PhotoFraming } from '@/shared/api/photo';

import styles from './EditorStage.module.css';
import { LayerOutline, type StageGuides } from './LayerOutline';
import { SnapGuides } from './SnapGuides';
import { StageToolbar, type StageToolbarProps } from './StageToolbar';

const NO_GUIDES: StageGuides = { x: [], y: [] };
const NO_CURSOR = '—';
/** Рамка вырезания на холсте: название и вид — как у фигуры, чтобы растягивалась свободно */
const FRAGMENT_OUTLINE = { type: 'shape', name: 'Фрагмент', rotation: 0 } as const;
const FRAGMENT_STATUS = 'Фрагмент: растяните рамку на вырезаемом и нажмите «Вырезать» в свойствах';
const FRAGMENT_HINT =
  'Фрагмент: перетащите рамку или растяните за ручки — она задаёт, что вырезать из картинки слоя';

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
  onPickColor: (point: StagePoint) => void;
  /** Идёт вырезание фрагмента: рамка выделения на холсте; слои под ней не выделяются */
  fragment: { rect: TemplateRect; onChange: (rect: TemplateRect) => void } | null;
  toolbar: Omit<StageToolbarProps, 'handTool' | 'onToggleHand' | 'snapping' | 'picking'>;
}

interface StagePictureProps {
  ready: ReadyTemplate;
  /** Экранных пикселей на пиксель макета */
  scale: number;
  testPhoto: HTMLImageElement | null;
  testFraming: PhotoFraming | null;
}

/** Кадр шаблона на canvas: перерисовывается, когда меняются шаблон, тестовое фото или масштаб. */
function StagePicture({ ready, scale, testPhoto, testFraming }: StagePictureProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [paintFailed, setPaintFailed] = useState(false);
  // картинку крупнее макета не растягиваем: при масштабе 200% её увеличивает CSS
  const bitmapScale = bitmapScaleFor(
    scale,
    typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1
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

  return (
    <>
      <canvas ref={canvasRef} className={styles.canvas} />
      {(paintFailed || ready.status === 'error') && (
        <div className={styles.error} role="alert">
          {ready.status === 'error' ? ready.message : 'Не удалось отрисовать шаблон'}
        </div>
      )}
    </>
  );
}

/** Холст редактора шаблона: кадр на canvas и рамки слоёв над ним, на общем рабочем поле. */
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
  fragment,
  toolbar,
}: EditorStageProps) {
  const coordsRef = useRef<HTMLSpanElement>(null);
  const [guides, setGuides] = useState<StageGuides>(NO_GUIDES);
  const [handTool, setHandTool] = useState(false);

  const { width, height } = document.canvas;

  const snapTargets = useMemo(
    () => buildSnapTargets(document.canvas, document.layers, selectedLayerId),
    [document, selectedLayerId]
  );
  const outlines = document.layers.filter((layer) => layer.visible && !layer.locked);

  /** Координаты курсора пишет прямо в узел: перерисовывать холст на каждом движении дорого. */
  const writeCoords = (point: StagePoint | null) => {
    const coords = coordsRef.current;
    if (coords) {
      coords.textContent = point ? `${Math.round(point.x)}, ${Math.round(point.y)}` : NO_CURSOR;
    }
  };

  const onOverlayPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
    scale: number,
    panMode: boolean
  ) => {
    if (event.button !== 0 || panMode) return;
    const box = event.currentTarget.getBoundingClientRect();
    const point = {
      x: (event.clientX - box.left) / scale,
      y: (event.clientY - box.top) / scale,
    };
    if (picking) {
      onPickColor(point);
      return;
    }
    // пока на холсте рамка вырезания, выделение слоя не меняется — клик мимо рамки ничего не делает
    if (fragment) return;
    // клик по пустому месту (мимо рамок слоёв) снимает выделение
    if (event.target === event.currentTarget) onSelect(null);
  };

  const selected = selectedLayerId
    ? document.layers.find((layer) => layer.id === selectedLayerId)
    : undefined;
  const statusFor = (panMode: boolean): string => {
    // подсказки короткие: в строке состояния рядом координаты, размер макета и масштаб
    if (picking) return 'Пипетка: кликните по холсту, чтобы взять цвет';
    if (fragment) return FRAGMENT_STATUS;
    if (panMode) return 'Рука: перетаскивайте холст. Ctrl + колесо — масштаб.';
    if (!selected) return 'Кликните по слою, чтобы выделить его';
    return `${selected.name}: x ${Math.round(selected.x)} · y ${Math.round(selected.y)} · ${Math.round(selected.width)} × ${Math.round(selected.height)}${selected.rotation ? ` · ${Math.round(selected.rotation)}°` : ''}`;
  };
  const waiting = ready.status === 'idle' || ready.status === 'loading';

  return (
    <CanvasStage
      zoom={zoom}
      onZoomChange={onZoomChange}
      content={document.canvas}
      handTool={handTool}
      boardClassName={styles.board}
      onCursorMove={writeCoords}
      toolbar={
        <StageToolbar
          {...toolbar}
          handTool={handTool}
          onToggleHand={() => setHandTool((prev) => !prev)}
          snapping={snapping}
          picking={picking}
        />
      }
      footer={({ fitScale, zoomBy, panMode }) => {
        const status = statusFor(panMode);
        return (
          <div className={styles.status}>
            <span className={styles.statusMain} title={status}>
              {status}
            </span>
            <span className={styles.statusFixed} ref={coordsRef}>
              {NO_CURSOR}
            </span>
            <span className={styles.statusFixed}>
              {width} × {height} px
            </span>
            <ZoomControl
              zoom={zoom}
              fitScale={fitScale}
              onZoomChange={onZoomChange}
              onZoomStep={zoomBy}
            />
          </div>
        );
      }}
    >
      {({ scale, panMode }) => (
        <>
          <StagePicture
            ready={ready}
            scale={scale}
            testPhoto={testPhoto}
            testFraming={testFraming}
          />

          <div
            className={[styles.overlay, picking ? styles.picking : ''].filter(Boolean).join(' ')}
            onPointerDown={(event) => onOverlayPointerDown(event, scale, panMode)}
          >
            {!picking &&
              outlines.map((layer) => (
                <LayerOutline
                  key={layer.id}
                  layer={layer}
                  canvas={document.canvas}
                  scale={scale}
                  selected={layer.id === selectedLayerId && !fragment}
                  snapping={snapping}
                  snapTargets={snapTargets}
                  interactive={!picking && !panMode && !fragment}
                  onSelect={() => onSelect(layer.id)}
                  onChange={(rect, rotation) => onChangeLayer(layer.id, rect, rotation)}
                  onCommit={onCommit}
                  onGuides={setGuides}
                />
              ))}
            {fragment && (
              <LayerOutline
                layer={{ ...fragment.rect, ...FRAGMENT_OUTLINE }}
                canvas={document.canvas}
                scale={scale}
                selected
                snapping={snapping}
                snapTargets={snapTargets}
                interactive={!panMode}
                onSelect={() => {}}
                onChange={(rect) => fragment.onChange(rect)}
                onCommit={() => {}}
                onGuides={setGuides}
                rotatable={false}
                hint={FRAGMENT_HINT}
              />
            )}
            <SnapGuides guides={guides} canvas={document.canvas} />
          </div>

          {waiting && <span className={styles.waiting}>Подготовка шаблона…</span>}
        </>
      )}
    </CanvasStage>
  );
}
