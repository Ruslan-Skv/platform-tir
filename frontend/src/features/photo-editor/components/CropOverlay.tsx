'use client';

import { type PointerEvent as ReactPointerEvent, useRef } from 'react';

import type { ResizeHandle } from '@/features/photo-template/engine/layer-geometry';

import { type CropRect, type Size, moveCrop, rectAspect, resizeCrop } from '../engine/geometry';
import styles from './CropOverlay.module.css';

const HANDLES: readonly ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

const HANDLE_TITLES: Record<ResizeHandle, string> = {
  nw: 'Изменить размер кадра за левый верхний угол',
  n: 'Изменить размер кадра за верхнюю сторону',
  ne: 'Изменить размер кадра за правый верхний угол',
  e: 'Изменить размер кадра за правую сторону',
  se: 'Изменить размер кадра за правый нижний угол',
  s: 'Изменить размер кадра за нижнюю сторону',
  sw: 'Изменить размер кадра за левый нижний угол',
  w: 'Изменить размер кадра за левую сторону',
};

interface Gesture {
  handle: ResizeHandle | null;
  startClientX: number;
  startClientY: number;
  startRect: CropRect;
  /** Пропорции формата кадра на момент начала жеста */
  formatAspect: number | null;
  /** Пропорции кадра на момент начала жеста — их держит Shift у свободного кадра */
  startAspect: number;
}

export interface CropOverlayProps {
  /** Размер доски — выпрямленного снимка, px */
  board: Size;
  /** Границы кадра — автокадр без пустых углов, px доски */
  bounds: CropRect;
  crop: CropRect;
  /** Пропорции формата кадра; null — свободный кадр */
  aspect: number | null;
  /** Экранных пикселей на пиксель доски */
  scale: number;
  /** Начался жест с рамкой кадра */
  onStart: () => void;
  /** Кадр во время жеста */
  onChange: (crop: CropRect) => void;
  /** Жест закончен — правка становится одним шагом истории */
  onCommit: () => void;
}

const percent = (value: number, total: number): string => `${(value / Math.max(1, total)) * 100}%`;

/**
 * Рамка кадра над снимком: всё, что останется за кадром, затемнено.
 * Кадр двигается перетаскиванием и растягивается за восемь ручек.
 */
export function CropOverlay({
  board,
  bounds,
  crop,
  aspect,
  scale,
  onStart,
  onChange,
  onCommit,
}: CropOverlayProps) {
  const gestureRef = useRef<Gesture | null>(null);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    const handle = target.closest('[data-handle]')?.getAttribute('data-handle') ?? null;
    onStart();
    gestureRef.current = {
      handle: handle ? (handle as ResizeHandle) : null,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startRect: crop,
      formatAspect: aspect,
      startAspect: rectAspect(crop),
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (!gesture) return;
    const dx = (event.clientX - gesture.startClientX) / scale;
    const dy = (event.clientY - gesture.startClientY) / scale;
    if (!gesture.handle) {
      onChange(moveCrop(gesture.startRect, dx, dy, bounds));
      return;
    }
    // у формата Shift на время отпускает пропорции, у свободного кадра — наоборот, держит исходные
    const keepAspect = event.shiftKey
      ? gesture.formatAspect
        ? null
        : gesture.startAspect
      : gesture.formatAspect;
    onChange(resizeCrop(gesture.startRect, gesture.handle, dx, dy, bounds, keepAspect));
  };

  const onPointerEnd = () => {
    if (!gestureRef.current) return;
    gestureRef.current = null;
    onCommit();
  };

  return (
    <div
      className={styles.overlay}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onLostPointerCapture={onPointerEnd}
    >
      <div
        className={styles.frame}
        style={{
          left: percent(crop.x, board.width),
          top: percent(crop.y, board.height),
          width: percent(crop.width, board.width),
          height: percent(crop.height, board.height),
        }}
        title="Кадр: перетащите, чтобы сместить. За ручки — изменить размер. Shift меняет поведение пропорций"
      >
        {HANDLES.map((handle) => (
          <span
            key={handle}
            data-handle={handle}
            className={`${styles.handle} ${styles[handle]}`}
            title={HANDLE_TITLES[handle]}
          />
        ))}
      </div>
    </div>
  );
}
