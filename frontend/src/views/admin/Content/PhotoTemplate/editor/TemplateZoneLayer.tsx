'use client';

import { type KeyboardEvent, type PointerEvent as ReactPointerEvent, useRef } from 'react';

import type { TemplateRect } from '@/features/photo-template/lib/photo-template.types';

import styles from './TemplateZoneLayer.module.css';

/** Виртуальная зона: само окно под фото — его тоже можно таскать и растягивать на холсте. */
export const PHOTO_WINDOW_ITEM_ID = '__photo-window';

export type StageItemKind = 'text' | 'image' | 'window';

export interface StageItem {
  id: string;
  kind: StageItemKind;
  rect: TemplateRect;
  label: string;
  enabled: boolean;
}

type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

const HANDLES: readonly Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const MIN_SIZE = 4;

interface DragState {
  id: string;
  handle: Handle | null;
  startClientX: number;
  startClientY: number;
  startRect: TemplateRect;
}

const KIND_CLASS: Record<StageItemKind, string> = {
  text: styles.zoneText,
  image: styles.zoneImage,
  window: styles.zoneWindow,
};

const HANDLE_CLASS: Record<Handle, string> = {
  nw: styles.handleNw,
  n: styles.handleN,
  ne: styles.handleNe,
  e: styles.handleE,
  se: styles.handleSe,
  s: styles.handleS,
  sw: styles.handleSw,
  w: styles.handleW,
};

function percent(part: number, whole: number): string {
  return `${(Math.max(0, part) / whole) * 100}%`;
}

function moveRect(rect: TemplateRect, dx: number, dy: number): TemplateRect {
  return { ...rect, x: rect.x + dx, y: rect.y + dy };
}

function resizeRect(start: TemplateRect, handle: Handle, dx: number, dy: number): TemplateRect {
  let left = start.x;
  let top = start.y;
  let right = start.x + start.width;
  let bottom = start.y + start.height;
  if (handle.includes('w')) left += dx;
  if (handle.includes('e')) right += dx;
  if (handle.includes('n')) top += dy;
  if (handle.includes('s')) bottom += dy;

  // не даём стороне схлопнуться: при перехлёсте фиксируем минимальный размер
  if (right - left < MIN_SIZE) {
    if (handle.includes('w')) left = right - MIN_SIZE;
    else right = left + MIN_SIZE;
  }
  if (bottom - top < MIN_SIZE) {
    if (handle.includes('n')) top = bottom - MIN_SIZE;
    else bottom = top + MIN_SIZE;
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export interface TemplateZoneLayerProps {
  items: StageItem[];
  selectedItemId: string | null;
  onSelectItem: (id: string | null) => void;
  onChangeItemRect: (id: string, rect: TemplateRect) => void;
  onRemoveItem: (id: string) => void;
  /** Размеры макета в px */
  imageWidth: number;
  imageHeight: number;
  /** Ширина холста в CSS-пикселях — чтобы переводить движение мыши в пиксели макета */
  displayWidth: number;
  editable: boolean;
  /** Рамки не ловят мышь (например, работает пипетка) */
  suspended?: boolean;
}

/** Рамки зон поверх холста: перетаскивание, растягивание за ручки, сдвиг стрелками, Delete. */
export function TemplateZoneLayer({
  items,
  selectedItemId,
  onSelectItem,
  onChangeItemRect,
  onRemoveItem,
  imageWidth,
  imageHeight,
  displayWidth,
  editable,
  suspended = false,
}: TemplateZoneLayerProps) {
  const dragRef = useRef<DragState | null>(null);

  const beginDrag = (
    event: ReactPointerEvent<HTMLElement>,
    item: StageItem,
    handle: Handle | null
  ) => {
    if (!editable || suspended) return;
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      id: item.id,
      handle,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startRect: item.rect,
    };
    onSelectItem(item.id);
    if (handle) event.currentTarget.parentElement?.focus();
    else event.currentTarget.focus();
  };

  const handleDragMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || displayWidth <= 0) return;
    const unit = imageWidth / displayWidth;
    const dx = (event.clientX - drag.startClientX) * unit;
    const dy = (event.clientY - drag.startClientY) * unit;
    const next =
      drag.handle === null
        ? moveRect(drag.startRect, dx, dy)
        : resizeRect(drag.startRect, drag.handle, dx, dy);
    onChangeItemRect(drag.id, next);
  };

  const handleDragEnd = () => {
    dragRef.current = null;
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>, item: StageItem) => {
    if (!editable || suspended) return;
    const step = event.shiftKey ? 10 : 1;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      onChangeItemRect(item.id, moveRect(item.rect, move[0], move[1]));
      return;
    }
    if ((event.key === 'Delete' || event.key === 'Backspace') && item.kind !== 'window') {
      event.preventDefault();
      onRemoveItem(item.id);
      return;
    }
    if (event.key === 'Escape') {
      onSelectItem(null);
    }
  };

  return (
    <div className={suspended ? `${styles.layer} ${styles.layerSuspended}` : styles.layer}>
      {items.map((item) => {
        const selected = item.id === selectedItemId;
        return (
          <div
            key={item.id}
            className={`${styles.zone} ${KIND_CLASS[item.kind]} ${selected ? styles.zoneSelected : ''} ${
              item.enabled ? '' : styles.zoneDisabled
            }`}
            style={{
              left: percent(item.rect.x, imageWidth),
              top: percent(item.rect.y, imageHeight),
              width: percent(item.rect.width, imageWidth),
              height: percent(item.rect.height, imageHeight),
            }}
            role="button"
            tabIndex={0}
            aria-label={item.label}
            aria-pressed={selected}
            title={`${item.label}${editable ? ' — стрелки: сдвиг, Shift+стрелки: шаг 10 px, Delete: удалить' : ''}`}
            onPointerDown={(event) => beginDrag(event, item, null)}
            onPointerMove={handleDragMove}
            onPointerUp={handleDragEnd}
            onPointerCancel={handleDragEnd}
            onKeyDown={(event) => handleKeyDown(event, item)}
          >
            <span className={styles.zoneLabel}>{item.label}</span>
            {editable &&
              selected &&
              HANDLES.map((handle) => (
                <span
                  key={handle}
                  className={`${styles.handle} ${HANDLE_CLASS[handle]}`}
                  onPointerDown={(event) => beginDrag(event, item, handle)}
                />
              ))}
          </div>
        );
      })}
    </div>
  );
}
