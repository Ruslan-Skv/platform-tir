'use client';

import { type PointerEvent as ReactPointerEvent, useRef } from 'react';

import { clamp01 } from '@/features/photo-template/lib/color-utils';

import type { Size } from '../engine/geometry';
import styles from './BlurLayer.module.css';

export interface BlurLayerProps {
  /** Размер доски — выпрямленного снимка, px */
  board: Size;
  /** Толщина кисти — доля ширины снимка */
  brushSize: number;
  /** Экранных пикселей на пиксель доски */
  scale: number;
  /** Начало мазка; координаты — доли ширины и высоты снимка */
  onStart: (point: { x: number; y: number }) => void;
  onExtend: (point: { x: number; y: number }) => void;
  /** Мазок закончен — он становится одним шагом истории */
  onEnd: () => void;
}

/** Мазок продолжается, когда курсор ушёл дальше этого расстояния — чтобы не перерисовывать кадр слишком часто */
const EXTEND_DISTANCE_CSS_PX = 3;

/**
 * Кисть размытия: слой над снимком принимает жесты и показывает кружок кисти вместо курсора.
 * Само размытие рисует canvas — слой только собирает линию мазка.
 */
export function BlurLayer({ board, brushSize, scale, onStart, onExtend, onEnd }: BlurLayerProps) {
  const brushRef = useRef<HTMLSpanElement>(null);
  const drawingRef = useRef(false);
  const lastRef = useRef<{ x: number; y: number } | null>(null);

  const toPoint = (event: ReactPointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return {
      x: clamp01((event.clientX - box.left) / Math.max(1, box.width)),
      y: clamp01((event.clientY - box.top) / Math.max(1, box.height)),
    };
  };

  /** Кружок кисти двигается без перерисовки React — прямо в узле. */
  const moveBrush = (event: ReactPointerEvent<HTMLDivElement>) => {
    const brush = brushRef.current;
    if (!brush) return;
    const box = event.currentTarget.getBoundingClientRect();
    brush.style.left = `${event.clientX - box.left}px`;
    brush.style.top = `${event.clientY - box.top}px`;
    brush.style.opacity = '1';
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    drawingRef.current = true;
    lastRef.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
    onStart(toPoint(event));
    event.preventDefault();
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    moveBrush(event);
    if (!drawingRef.current) return;
    const last = lastRef.current;
    if (
      last &&
      Math.hypot(event.clientX - last.x, event.clientY - last.y) < EXTEND_DISTANCE_CSS_PX
    ) {
      return;
    }
    lastRef.current = { x: event.clientX, y: event.clientY };
    onExtend(toPoint(event));
  };

  const onPointerEnd = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastRef.current = null;
    onEnd();
  };

  const diameter = Math.max(4, brushSize * board.width * scale);

  return (
    <div
      className={styles.layer}
      title="Кисть размытия: проведите по участку, который нужно скрыть — лицу, номеру, чужой вещи"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onLostPointerCapture={onPointerEnd}
      onPointerLeave={() => {
        if (brushRef.current) brushRef.current.style.opacity = '0';
      }}
    >
      <span
        ref={brushRef}
        className={styles.brush}
        style={{ width: diameter, height: diameter, opacity: 0 }}
        aria-hidden
      />
    </div>
  );
}
