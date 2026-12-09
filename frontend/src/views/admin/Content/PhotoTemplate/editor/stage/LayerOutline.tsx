'use client';

import { type PointerEvent as ReactPointerEvent, useRef } from 'react';

import type { TemplateLayer } from '@/features/photo-template/document/types';
import {
  MIN_LAYER_SIZE,
  type ResizeHandle,
  type SnapResult,
  type SnapTargets,
  clampLayerRect,
  isAxisAligned,
  moveRect,
  resizeLayerRect,
  rotationFromDrag,
  snapRect,
  snapResizedRect,
} from '@/features/photo-template/engine/layer-geometry';
import type { TemplateRect } from '@/features/photo-template/lib/photo-template.types';

import styles from './LayerOutline.module.css';

export type StageGuides = SnapResult['guides'];

const NO_GUIDES: StageGuides = { x: [], y: [] };
/** Привязка срабатывает, когда край в стольких экранных пикселях от линии-цели */
const SNAP_DISTANCE_CSS_PX = 6;
/** Ближе такого расстояния до верхнего края холста подпись и ручка поворота ставятся внутрь рамки */
const EDGE_ROOM_CSS_PX = 24;
const HANDLES: readonly ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
/** Подсказка при наведении на ручку растягивания */
const HANDLE_TITLES: Record<ResizeHandle, string> = {
  nw: 'Растянуть за левый верхний угол (Shift — держать пропорции)',
  n: 'Растянуть за верхнюю сторону',
  ne: 'Растянуть за правый верхний угол (Shift — держать пропорции)',
  e: 'Растянуть за правую сторону',
  se: 'Растянуть за правый нижний угол (Shift — держать пропорции)',
  s: 'Растянуть за нижнюю сторону',
  sw: 'Растянуть за левый нижний угол (Shift — держать пропорции)',
  w: 'Растянуть за левую сторону',
};

interface Gesture {
  kind: 'move' | 'resize' | 'rotate';
  handle: ResizeHandle | null;
  startClientX: number;
  startClientY: number;
  startRect: TemplateRect;
  startRotation: number;
  /** Центр слоя в экранных координатах на момент начала поворота */
  centerClientX: number;
  centerClientY: number;
}

const sameGuides = (a: StageGuides, b: StageGuides): boolean =>
  a.x.length === b.x.length && a.y.length === b.y.length && a.x[0] === b.x[0] && a.y[0] === b.y[0];

/** Часть слоя, по которой рамка показывает и ведёт жесты; для рамки выделения хватает прямоугольника. */
export type OutlineLayer = TemplateRect & {
  type: TemplateLayer['type'];
  name: string;
  rotation: number;
};

export interface LayerOutlineProps {
  layer: OutlineLayer;
  canvas: { width: number; height: number };
  /** Экранных пикселей в одном пикселе макета */
  scale: number;
  selected: boolean;
  snapping: boolean;
  snapTargets: SnapTargets;
  /** false — слой не реагирует на мышь (заблокирован или на холсте пипетка) */
  interactive: boolean;
  onSelect: () => void;
  /** Правка во время жеста: новое положение, размер или поворот */
  onChange: (rect: TemplateRect, rotation: number) => void;
  /** Жест закончен — накопленные правки становятся одним шагом истории */
  onCommit: () => void;
  onGuides: (guides: StageGuides) => void;
  /** false — без ручки поворота: рамку выделения фрагмента не поворачивают */
  rotatable?: boolean;
  /** Своя подсказка при наведении; по умолчанию — как двигать и растягивать слой */
  hint?: string;
}

/**
 * Рамка слоя над холстом: перетаскивание, растягивание за 8 ручек и поворот.
 * Картинку рисует canvas — рамка только принимает жесты и показывает выделение.
 */
export function LayerOutline({
  layer,
  canvas,
  scale,
  selected,
  snapping,
  snapTargets,
  interactive,
  onSelect,
  onChange,
  onCommit,
  onGuides,
  rotatable = true,
  hint,
}: LayerOutlineProps) {
  const gestureRef = useRef<Gesture | null>(null);
  const lastGuidesRef = useRef<StageGuides>(NO_GUIDES);

  const showGuides = (guides: StageGuides) => {
    if (sameGuides(lastGuidesRef.current, guides)) return;
    lastGuidesRef.current = guides;
    onGuides(guides);
  };

  /** Иконка всегда сохраняет пропорции, картинка — пока не зажат Shift, остальным Shift их держит. */
  const keepAspectFor = (shiftKey: boolean): boolean => {
    if (layer.type === 'icon') return true;
    if (layer.type === 'picture') return !shiftKey;
    return shiftKey;
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!interactive || event.button !== 0) return;
    const target = event.target as HTMLElement;
    const handle = target.closest('[data-handle]')?.getAttribute('data-handle') ?? null;
    const box = event.currentTarget.getBoundingClientRect();
    gestureRef.current = {
      kind: handle === 'rotate' ? 'rotate' : handle ? 'resize' : 'move',
      handle: handle && handle !== 'rotate' ? (handle as ResizeHandle) : null,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startRect: { x: layer.x, y: layer.y, width: layer.width, height: layer.height },
      startRotation: layer.rotation,
      centerClientX: box.left + box.width / 2,
      centerClientY: box.top + box.height / 2,
    };
    onSelect();
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
    event.stopPropagation();
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (!gesture) return;
    const dx = (event.clientX - gesture.startClientX) / scale;
    const dy = (event.clientY - gesture.startClientY) / scale;
    const rotated = !isAxisAligned(gesture.startRotation);
    const threshold = SNAP_DISTANCE_CSS_PX / scale;

    if (gesture.kind === 'move') {
      let rect = clampLayerRect(moveRect(gesture.startRect, dx, dy), canvas);
      let guides = NO_GUIDES;
      if (snapping && !rotated) {
        const snapped = snapRect(rect, snapTargets, threshold);
        rect = snapped.rect;
        guides = snapped.guides;
      }
      onChange(rect, gesture.startRotation);
      showGuides(guides);
      return;
    }

    if (gesture.kind === 'resize' && gesture.handle) {
      let rect = resizeLayerRect(gesture.startRect, gesture.handle, dx, dy, {
        rotation: gesture.startRotation,
        keepAspect: keepAspectFor(event.shiftKey),
      });
      let guides = NO_GUIDES;
      if (snapping && !rotated) {
        const snapped = snapResizedRect(
          gesture.startRect,
          rect,
          gesture.handle,
          snapTargets,
          threshold
        );
        // привязка не должна схлопывать сторону, к которой тянули
        if (snapped.rect.width >= MIN_LAYER_SIZE && snapped.rect.height >= MIN_LAYER_SIZE) {
          rect = snapped.rect;
          guides = snapped.guides;
        }
      }
      onChange(rect, gesture.startRotation);
      showGuides(guides);
      return;
    }

    onChange(
      gesture.startRect,
      rotationFromDrag(
        { x: gesture.centerClientX, y: gesture.centerClientY },
        { x: gesture.startClientX, y: gesture.startClientY },
        { x: event.clientX, y: event.clientY },
        gesture.startRotation,
        event.shiftKey
      )
    );
  };

  const onPointerEnd = () => {
    if (!gestureRef.current) return;
    gestureRef.current = null;
    showGuides(NO_GUIDES);
    onCommit();
  };

  // подписи и ручке поворота нужно место над рамкой: у верхнего края холста их обрезало бы окно
  const controlsInside = layer.y / scale < EDGE_ROOM_CSS_PX;
  const className = [
    styles.outline,
    selected ? styles.selected : '',
    layer.type === 'photo' ? styles.photo : '',
    !interactive ? styles.inert : '',
    controlsInside ? styles.insideControls : '',
  ]
    .filter(Boolean)
    .join(' ');

  // положение и размер — в процентах от холста: рамка едет вместе с окном при любом масштабе
  return (
    <div
      className={className}
      title={
        hint ??
        `${layer.name}: перетащите, чтобы переместить. Стрелки клавиатуры сдвигают на 1 px (с Shift — на 10 px)`
      }
      style={{
        left: `${(layer.x / canvas.width) * 100}%`,
        top: `${(layer.y / canvas.height) * 100}%`,
        width: `${(layer.width / canvas.width) * 100}%`,
        height: `${(layer.height / canvas.height) * 100}%`,
        transform: `rotate(${layer.rotation}deg)`,
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
    >
      {selected && (
        <>
          <span className={styles.label}>{layer.name}</span>
          {HANDLES.map((handle) => (
            <span
              key={handle}
              data-handle={handle}
              className={`${styles.handle} ${styles[handle]}`}
              title={HANDLE_TITLES[handle]}
            />
          ))}
          {rotatable && (
            <span
              data-handle="rotate"
              className={styles.rotateHandle}
              title="Повернуть слой вокруг центра (Shift — шаг по 15°)"
            />
          )}
        </>
      )}
    </div>
  );
}
