'use client';

import { type MouseEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { ReadyPhotoTemplate } from '@/features/photo-template/lib/load-template';
import type { TemplateRect } from '@/features/photo-template/lib/photo-template.types';
import { renderTemplateFrame } from '@/features/photo-template/lib/render';
import type { PhotoFraming } from '@/shared/api/photo';

import type { TestPhoto } from '../hooks/usePhotoTemplatePage';
import styles from './TemplateStage.module.css';
import { type StageItem, TemplateZoneLayer } from './TemplateZoneLayer';

export type StageZoom = 'fit' | 0.5 | 1;

/**
 * Растровая плотность холста — не выше этой доли макета: 3024×4032 в 2x это 48 мегапикселей,
 * базовый слой такого размера собирается заметно дольше, чем движется мышь.
 */
const MAX_BITMAP_SCALE = 0.6;
const MAX_DPR = 2;

/** Поля вокруг холста — margin .canvasWrap в TemplateStage.module.css; «вписать» считает ширину без них. */
const CANVAS_WRAP_MARGIN = 16;

const ZOOM_OPTIONS: ReadonlyArray<{ value: StageZoom; label: string }> = [
  { value: 'fit', label: 'Вписать' },
  { value: 0.5, label: '50%' },
  { value: 1, label: '100%' },
];

export interface TemplateStageProps {
  template: ReadyPhotoTemplate | null;
  zoom: StageZoom;
  onZoomChange: (zoom: StageZoom) => void;
  picking: boolean;
  onTogglePicking: () => void;
  onPickColor: (point: { x: number; y: number }) => void;
  items: StageItem[];
  selectedItemId: string | null;
  onSelectItem: (id: string | null) => void;
  onChangeItemRect: (id: string, rect: TemplateRect) => void;
  onRemoveItem: (id: string) => void;
  editable: boolean;
  testPhoto: TestPhoto | null;
  testFraming: PhotoFraming | null;
  onSelectTestPhoto: (file: File | null) => void;
}

/** Живое превью шаблона: canvas с рамками зон, масштаб, пипетка, тестовое фото. */
export function TemplateStage({
  template,
  zoom,
  onZoomChange,
  picking,
  onTogglePicking,
  onPickColor,
  items,
  selectedItemId,
  onSelectItem,
  onChangeItemRect,
  onRemoveItem,
  editable,
  testPhoto,
  testFraming,
  onSelectTestPhoto,
}: TemplateStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const [dpr, setDpr] = useState(1);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const update = () => setContainerWidth(container.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(container);
    setDpr(Math.min(MAX_DPR, window.devicePixelRatio || 1));
    return () => observer.disconnect();
  }, []);

  // появление вертикальной прокрутки под холстом уменьшает clientWidth, но не размер контейнера —
  // ResizeObserver об этом не узнаёт; сверяем ширину после каждого изменения (и первого замера)
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (container && container.clientWidth !== containerWidth)
      setContainerWidth(container.clientWidth);
  }, [containerWidth]);

  const imageWidth = template?.config.image.width ?? 0;
  const imageHeight = template?.config.image.height ?? 0;
  // иначе к вписанному холсту добавляются поля — и появляется горизонтальная прокрутка
  const fitScale =
    imageWidth > 0 && containerWidth > CANVAS_WRAP_MARGIN * 2
      ? Math.min(1, (containerWidth - CANVAS_WRAP_MARGIN * 2) / imageWidth)
      : 0;
  const displayScale = zoom === 'fit' ? fitScale : zoom;
  const bitmapScale = Math.min(MAX_BITMAP_SCALE, displayScale * dpr);
  const displayWidth = Math.round(imageWidth * displayScale);
  const displayHeight = Math.round(imageHeight * displayScale);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !template || displayScale <= 0) return;
    renderTemplateFrame(template, bitmapScale, {
      placeholder: true,
      photo: testPhoto?.image ?? null,
      framing: testPhoto ? (testFraming ?? null) : null,
      target: canvas,
    });
  }, [template, displayScale, bitmapScale, testPhoto, testFraming]);

  const handleCanvasClick = (event: MouseEvent<HTMLCanvasElement>) => {
    if (!picking) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    onPickColor({
      x: ((event.clientX - bounds.left) / bounds.width) * imageWidth,
      y: ((event.clientY - bounds.top) / bounds.height) * imageHeight,
    });
  };

  const handleTestPhotoInput = (files: FileList | null) => {
    onSelectTestPhoto(files?.[0] ?? null);
  };

  return (
    <div className={styles.stage}>
      <div className={styles.toolbar}>
        <div className={styles.zoomGroup} role="group" aria-label="Масштаб превью">
          {ZOOM_OPTIONS.map((option) => (
            <button
              key={option.label}
              type="button"
              className={`${styles.toolButton} ${zoom === option.value ? styles.toolButtonActive : ''}`}
              onClick={() => onZoomChange(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={`${styles.toolButton} ${picking ? styles.toolButtonActive : ''}`}
          onClick={onTogglePicking}
          disabled={!editable || !template}
          title="Взять цвет с макета для выбранной замены или для фона"
        >
          {picking ? 'Выберите цвет…' : 'Пипетка'}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className={styles.hiddenInput}
          onChange={(event) => {
            handleTestPhotoInput(event.target.files);
            event.target.value = '';
          }}
        />
        {testPhoto ? (
          <button
            type="button"
            className={styles.toolButton}
            onClick={() => onSelectTestPhoto(null)}
          >
            Убрать тестовое фото
          </button>
        ) : (
          <button
            type="button"
            className={styles.toolButton}
            onClick={() => fileInputRef.current?.click()}
          >
            Тестовое фото
          </button>
        )}
      </div>

      {picking && (
        <p className={styles.pickingHint}>Кликните по макету, чтобы взять цвет. Esc — отмена.</p>
      )}

      <div ref={containerRef} className={`${styles.scroll} ${picking ? styles.picking : ''}`}>
        {template && displayScale > 0 ? (
          <div className={styles.canvasWrap}>
            <canvas
              ref={canvasRef}
              className={styles.canvas}
              style={{ width: displayWidth, height: displayHeight }}
              onClick={handleCanvasClick}
            />
            <TemplateZoneLayer
              items={items}
              selectedItemId={selectedItemId}
              onSelectItem={onSelectItem}
              onChangeItemRect={onChangeItemRect}
              onRemoveItem={onRemoveItem}
              imageWidth={imageWidth}
              imageHeight={imageHeight}
              displayWidth={displayWidth}
              editable={editable}
              suspended={picking}
            />
          </div>
        ) : (
          <p className={styles.empty}>Загрузка макета…</p>
        )}
      </div>
    </div>
  );
}
