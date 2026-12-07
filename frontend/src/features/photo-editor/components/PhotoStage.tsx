'use client';

import { type ReactNode, useEffect, useMemo, useRef } from 'react';

import {
  CanvasStage,
  type StagePoint,
} from '@/features/photo-template/components/stage/CanvasStage';
import { ZoomControl } from '@/features/photo-template/components/stage/ZoomControl';
import {
  normalizeAnyDocument,
  templateCanvasSize,
} from '@/features/photo-template/document/dispatch';
import type { StageZoom } from '@/features/photo-template/lib/stage-zoom';

import { type Size, photoGeometry, rectFromRelative, rectToRelative } from '../engine/geometry';
import type { ToneLevels } from '../engine/tone';
import { useOverlayImages } from '../hooks/useOverlayImages';
import type { EditorPhoto } from '../hooks/usePhotoEditor';
import { useProcessedPreview } from '../hooks/useProcessedPreview';
import type {
  OverlayItem,
  PhotoEdit,
  PhotoEditorTool,
  PhotoPreviewMode,
  RelativeRect,
} from '../model/photo-edit.types';
import { BlurLayer } from './BlurLayer';
import { CropOverlay } from './CropOverlay';
import { FramedPreview, type PhotoFrameSource } from './FramedPreview';
import { OverlayFrames } from './OverlayFrames';
import styles from './PhotoStage.module.css';

const NO_OVERLAYS: readonly OverlayItem[] = [];
const NO_CURSOR = '—';
const NO_SIZE: Size = { width: 0, height: 0 };
/** Кадр и автокадр совпадают с точностью до долей пикселя превью */
const AUTO_CROP_EPSILON = 0.001;

function isAutoCrop(crop: RelativeRect, inner: RelativeRect): boolean {
  return (
    Math.abs(crop.x - inner.x) < AUTO_CROP_EPSILON &&
    Math.abs(crop.y - inner.y) < AUTO_CROP_EPSILON &&
    Math.abs(crop.width - inner.width) < AUTO_CROP_EPSILON &&
    Math.abs(crop.height - inner.height) < AUTO_CROP_EPSILON
  );
}

export interface PhotoStageProps {
  photo: EditorPhoto | null;
  edit: PhotoEdit | null;
  tool: PhotoEditorTool;
  previewMode: PhotoPreviewMode;
  frame: PhotoFrameSource | null;
  zoom: StageZoom;
  onZoomChange: (zoom: StageZoom) => void;
  handTool: boolean;
  /** Идёт жест — превью собирается уменьшенным и быстрым */
  interacting: boolean;
  /** Панель инструментов над рабочим полем */
  toolbar: ReactNode;
  /** Сообщение на доске: читаются файлы, ошибка обработки */
  note: ReactNode;
  /** Снимков нет — что показать вместо доски */
  empty: ReactNode;
  /** Пропорции формата кадра; null — свободный */
  cropAspect: number | null;
  onCropDraft: (crop: RelativeRect | null) => void;
  selectedOverlayId: string | null;
  onSelectOverlay: (id: string | null) => void;
  onOverlayDraft: (id: string, patch: Partial<OverlayItem>) => void;
  /** Толщина кисти — доля ширины снимка */
  brushSize: number;
  onStartStroke: (point: { x: number; y: number }) => void;
  onExtendStroke: (point: { x: number; y: number }) => void;
  /** Начался жест на снимке — превью на время собирается уменьшенным */
  onGestureStart: () => void;
  /** Жест закончен — правка становится одним шагом истории */
  onGestureEnd: () => void;
  /** Автоматические уровни, рассчитанные при сборке кадра, — панель тона их показывает */
  onAutoLevels?: (levels: ToneLevels | null) => void;
}

/**
 * Рабочее поле редактора: обработанный снимок на общем поле с навигацией,
 * а над ним — рамки текущего инструмента (кадр, надписи или кисть размытия).
 */
export function PhotoStage({
  photo,
  edit,
  tool,
  previewMode,
  frame,
  zoom,
  onZoomChange,
  handTool,
  interacting,
  toolbar,
  note,
  empty,
  cropAspect,
  onCropDraft,
  selectedOverlayId,
  onSelectOverlay,
  onOverlayDraft,
  brushSize,
  onStartStroke,
  onExtendStroke,
  onGestureStart,
  onGestureEnd,
  onAutoLevels,
}: PhotoStageProps) {
  const coordsRef = useRef<HTMLSpanElement>(null);
  const onAutoLevelsRef = useRef(onAutoLevels);
  onAutoLevelsRef.current = onAutoLevels;

  // кадр и кисть работают по всему выпрямленному снимку, остальные — по готовому кадру
  const framed = previewMode === 'framed' && frame !== null;
  const straightenMode = !framed && (tool === 'crop' || tool === 'blur');
  const images = useOverlayImages(edit?.overlays ?? NO_OVERLAYS);
  const preview = useProcessedPreview(
    photo,
    edit,
    straightenMode ? 'straightened' : 'output',
    interacting,
    images
  );

  useEffect(() => {
    onAutoLevelsRef.current?.(straightenMode ? null : preview.autoLevels);
  }, [preview.autoLevels, straightenMode]);

  /** Геометрия в масштабе превью: ею считаются рамки над снимком. */
  const geometry = useMemo(
    () =>
      photo && edit
        ? photoGeometry(
            { width: photo.preview.naturalWidth, height: photo.preview.naturalHeight },
            edit
          )
        : null,
    [photo, edit]
  );

  const frameDocument = useMemo(
    () => (frame ? normalizeAnyDocument(frame.document) : null),
    [frame]
  );
  const framedSize = framed && frameDocument ? templateCanvasSize(frameDocument) : null;
  /** Размер доски в px: рамки над снимком положение считают в долях от него */
  const content: Size = framedSize ?? preview.size;

  // координаты курсора — в пикселях исходника (в рамке доска и есть макет)
  const previewToSource =
    photo && photo.preview.naturalWidth > 0 ? photo.width / photo.preview.naturalWidth : 1;
  const cursorScale =
    photo && geometry && content.width > 0 && !framed
      ? ((straightenMode ? geometry.straightened.width : geometry.frame.width) / content.width) *
        previewToSource
      : 1;

  /** Координаты курсора пишет прямо в узел: перерисовывать поле на каждом движении дорого. */
  const writeCoords = (point: StagePoint | null) => {
    const coords = coordsRef.current;
    if (!coords) return;
    coords.textContent = point
      ? `${Math.round(point.x * cursorScale)}, ${Math.round(point.y * cursorScale)}`
      : NO_CURSOR;
  };

  const output = useMemo(() => {
    if (!photo || !edit) return NO_SIZE;
    return photoGeometry({ width: photo.width, height: photo.height }, edit).frame;
  }, [photo, edit]);

  const status = photo
    ? framed && frame
      ? `В рамке «${frame.name}» · ${framedSize?.width ?? 0} × ${framedSize?.height ?? 0} px`
      : `Готовый кадр: ${Math.round(output.width)} × ${Math.round(output.height)} px`
    : 'Добавьте фото, чтобы начать обработку';

  return (
    <CanvasStage
      zoom={zoom}
      onZoomChange={onZoomChange}
      content={content}
      handTool={handTool}
      boardClassName={styles.board}
      onCursorMove={writeCoords}
      toolbar={toolbar}
      footer={({ fitScale, zoomBy }) => (
        <div className={styles.status}>
          <span className={styles.statusMain} title={status}>
            {status}
          </span>
          <span className={styles.statusFixed} ref={coordsRef}>
            {NO_CURSOR}
          </span>
          <ZoomControl
            zoom={zoom}
            fitScale={fitScale}
            onZoomChange={onZoomChange}
            onZoomStep={zoomBy}
          />
        </div>
      )}
    >
      {({ scale, panMode }) => (
        <>
          {/* обработанный снимок остаётся в DOM и в рамке: из этого canvas рамка берёт картинку */}
          {photo && (
            <canvas
              ref={preview.canvasRef}
              className={framed ? styles.canvasSource : styles.canvas}
            />
          )}
          {photo && framed && frame && (
            <FramedPreview
              frame={frame}
              photo={preview.canvasRef.current}
              photoSize={preview.size}
              scale={scale}
              version={preview.version}
            />
          )}

          {photo && !panMode && straightenMode && tool === 'crop' && geometry && (
            <CropOverlay
              board={content}
              bounds={rectFromRelative(geometry.inner, geometry.straightened)}
              crop={rectFromRelative(geometry.crop, geometry.straightened)}
              aspect={cropAspect}
              scale={scale}
              onStart={onGestureStart}
              onChange={(rect) => {
                const next = rectToRelative(rect, geometry.straightened);
                // кадр, совпавший с автокадром, — снова автоматический:
                // иначе движение, которое ничего не изменило, станет шагом истории
                onCropDraft(isAutoCrop(next, geometry.inner) ? null : next);
              }}
              onCommit={onGestureEnd}
            />
          )}

          {photo && !panMode && straightenMode && tool === 'blur' && (
            <BlurLayer
              board={content}
              brushSize={brushSize}
              scale={scale}
              onStart={(point) => {
                onGestureStart();
                onStartStroke(point);
              }}
              onExtend={onExtendStroke}
              onEnd={onGestureEnd}
            />
          )}

          {photo && !panMode && !straightenMode && tool === 'overlays' && edit && (
            <OverlayFrames
              overlays={edit.overlays}
              selectedId={selectedOverlayId}
              board={content}
              scale={scale}
              onStart={onGestureStart}
              onSelect={onSelectOverlay}
              onChange={onOverlayDraft}
              onCommit={onGestureEnd}
            />
          )}

          {photo ? note : empty}
          {photo && preview.error && (
            <div className={styles.error} role="alert">
              {preview.error}
            </div>
          )}
        </>
      )}
    </CanvasStage>
  );
}
