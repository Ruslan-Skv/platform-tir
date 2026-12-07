'use client';

import { type PointerEvent as ReactPointerEvent, useRef } from 'react';

import { clamp } from '@/features/photo-template/lib/color-utils';

import type { Size } from '../engine/geometry';
import { type OverlayBox, overlayBox } from '../engine/overlays';
import type { OverlayItem } from '../model/photo-edit.types';
import styles from './OverlayFrames.module.css';

type Corner = 'nw' | 'ne' | 'sw' | 'se';

const CORNERS: readonly Corner[] = ['nw', 'ne', 'sw', 'se'];

const CORNER_TITLES: Record<Corner, string> = {
  nw: 'Изменить размер за левый верхний угол',
  ne: 'Изменить размер за правый верхний угол',
  sw: 'Изменить размер за левый нижний угол',
  se: 'Изменить размер за правый нижний угол',
};

interface Gesture {
  id: string;
  corner: Corner | null;
  startClientX: number;
  startClientY: number;
  start: OverlayItem;
  startBox: OverlayBox;
}

export interface OverlayFramesProps {
  overlays: readonly OverlayItem[];
  selectedId: string | null;
  /** Размер доски — готового кадра, px */
  board: Size;
  /** Экранных пикселей на пиксель доски */
  scale: number;
  onSelect: (id: string | null) => void;
  /** Начался жест с надписью или логотипом */
  onStart: () => void;
  /** Положение и размер во время жеста */
  onChange: (id: string, patch: Partial<OverlayItem>) => void;
  /** Жест закончен — правка становится одним шагом истории */
  onCommit: () => void;
}

/** Где на кадре лежит надпись или логотип, px доски. */
function boxOf(overlay: OverlayItem, board: Size): OverlayBox {
  return overlayBox(overlay, board.width, board.height);
}

const percent = (value: number, total: number): string => `${(value / Math.max(1, total)) * 100}%`;

/**
 * Рамки надписей и логотипов над готовым кадром: перетаскивание и изменение размера за углы.
 * Сам текст и картинки рисует canvas — рамки только показывают, где они лежат.
 */
export function OverlayFrames({
  overlays,
  selectedId,
  board,
  scale,
  onSelect,
  onStart,
  onChange,
  onCommit,
}: OverlayFramesProps) {
  const gestureRef = useRef<Gesture | null>(null);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>, overlay: OverlayItem) => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    const corner = target.closest('[data-corner]')?.getAttribute('data-corner') ?? null;
    gestureRef.current = {
      id: overlay.id,
      corner: corner ? (corner as Corner) : null,
      startClientX: event.clientX,
      startClientY: event.clientY,
      start: overlay,
      startBox: boxOf(overlay, board),
    };
    onSelect(overlay.id);
    onStart();
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
    event.stopPropagation();
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (!gesture) return;
    const dx = (event.clientX - gesture.startClientX) / scale;
    const dy = (event.clientY - gesture.startClientY) / scale;
    const { start, startBox } = gesture;
    if (!gesture.corner) {
      onChange(gesture.id, {
        x: (startBox.x + dx) / board.width,
        y: (startBox.y + dy) / board.height,
      });
      return;
    }
    const west = gesture.corner.includes('w');
    const north = gesture.corner.includes('n');
    const width = startBox.width + (west ? -dx : dx);
    const height = startBox.height + (north ? -dy : dy);
    // масштаб — по стороне, которая изменилась сильнее, как у кадра
    const factor = Math.max(
      0.05,
      Math.max(width / Math.max(1, startBox.width), height / Math.max(1, startBox.height))
    );
    const anchorX = west ? startBox.x + startBox.width : startBox.x;
    const anchorY = north ? startBox.y + startBox.height : startBox.y;
    const nextWidth = startBox.width * factor;
    const nextHeight = startBox.height * factor;
    const x = (west ? anchorX - nextWidth : anchorX) / board.width;
    const y = (north ? anchorY - nextHeight : anchorY) / board.height;
    // у надписи размер задаёт шрифт, у логотипа — ширина
    onChange(
      gesture.id,
      start.type === 'text'
        ? { x, y, size: clamp(start.size * factor, 0.006, 0.6) }
        : { x, y, width: clamp(start.width * factor, 0.02, 2) }
    );
  };

  const onPointerEnd = () => {
    if (!gestureRef.current) return;
    gestureRef.current = null;
    onCommit();
  };

  return (
    <div
      className={styles.overlay}
      onPointerDown={(event) => {
        // клик по пустому месту снимает выделение
        if (event.target === event.currentTarget) onSelect(null);
      }}
    >
      {overlays.map((overlay) => {
        const box = boxOf(overlay, board);
        const selected = overlay.id === selectedId;
        return (
          <div
            key={overlay.id}
            className={[styles.frame, selected ? styles.selected : ''].filter(Boolean).join(' ')}
            style={{
              left: percent(box.x, board.width),
              top: percent(box.y, board.height),
              width: percent(box.width, board.width),
              height: percent(box.height, board.height),
            }}
            title={
              overlay.type === 'text'
                ? 'Надпись: перетащите, чтобы переместить. За углы — изменить размер'
                : 'Логотип: перетащите, чтобы переместить. За углы — изменить размер'
            }
            onPointerDown={(event) => onPointerDown(event, overlay)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
            onLostPointerCapture={onPointerEnd}
          >
            {selected &&
              CORNERS.map((corner) => (
                <span
                  key={corner}
                  data-corner={corner}
                  className={`${styles.handle} ${styles[corner]}`}
                  title={CORNER_TITLES[corner]}
                />
              ))}
          </div>
        );
      })}
    </div>
  );
}
