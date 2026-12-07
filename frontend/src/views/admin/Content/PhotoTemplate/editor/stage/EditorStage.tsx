'use client';

import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import type { TemplateDocument } from '@/features/photo-template/document/types';
import { buildSnapTargets } from '@/features/photo-template/engine/layer-geometry';
import { renderTemplate } from '@/features/photo-template/engine/render-template';
import type { ReadyTemplate } from '@/features/photo-template/hooks/useReadyTemplate';
import { clamp } from '@/features/photo-template/lib/color-utils';
import type { TemplateRect } from '@/features/photo-template/lib/photo-template.types';
import type { PhotoFraming } from '@/shared/api/photo';

import type { StageZoom } from '../hooks/usePhotoTemplateEditor';
import styles from './EditorStage.module.css';
import { LayerOutline, type StageGuides } from './LayerOutline';
import { SnapGuides } from './SnapGuides';
import { StageToolbar, type StageToolbarProps } from './StageToolbar';
import { ZoomControl } from './ZoomControl';
import { ZOOM_KEY_STEP, bitmapScaleFor, stepZoom, wheelZoomFactor } from './stage-zoom';

/** Поля вокруг холста, которые оставляет «Вписать» */
const STAGE_PADDING_CSS_PX = 16;
/** Масштаб, пока область холста не измерена */
const INITIAL_FIT_SCALE = 0.1;
/**
 * Столько холста должно оставаться в окне: дальше прокрутка не уходит,
 * чтобы холст нельзя было потерять в свободном поле вокруг него
 */
const MIN_VISIBLE_CSS_PX = 48;
const NO_GUIDES: StageGuides = { x: [], y: [] };
const NO_CURSOR = '—';
/** Точка макета, которая должна остаться под курсором при изменении масштаба */
interface ZoomAnchor {
  x: number;
  y: number;
  clientX: number;
  clientY: number;
}
interface PanGesture {
  pointerId: number;
  clientX: number;
  clientY: number;
  left: number;
  top: number;
}
interface StageSize {
  width: number;
  height: number;
}

/** Прокрутка в заданное место — но так, чтобы часть холста осталась в окне. */
function scrollStageTo(
  scroll: HTMLDivElement,
  left: number,
  top: number,
  viewport: StageSize,
  board: StageSize
) {
  scroll.scrollLeft = clamp(
    left,
    MIN_VISIBLE_CSS_PX,
    viewport.width + board.width - MIN_VISIBLE_CSS_PX
  );
  scroll.scrollTop = clamp(
    top,
    MIN_VISIBLE_CSS_PX,
    viewport.height + board.height - MIN_VISIBLE_CSS_PX
  );
}

/** Холст по центру окна: он в середине свободного поля, остаётся докрутить до этой середины. */
function centerStage(scroll: HTMLDivElement) {
  const left = (scroll.scrollWidth - scroll.clientWidth) / 2;
  const top = (scroll.scrollHeight - scroll.clientHeight) / 2;
  if (Math.abs(scroll.scrollLeft - left) < 0.5 && Math.abs(scroll.scrollTop - top) < 0.5) return;
  scroll.scrollLeft = left;
  scroll.scrollTop = top;
}

/** Пробел не перехватываем там, где он и так нажимает кнопку или ссылку, и в открытых окнах */
function keepsNativeKeys(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(
    target.closest(
      'input, textarea, select, [contenteditable="true"], button, a, [role="button"], [role="dialog"]'
    )
  );
}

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
  toolbar: Omit<StageToolbarProps, 'handTool' | 'onToggleHand' | 'snapping' | 'picking'>;
}

/**
 * Холст редактора: кадр шаблона на canvas и рамки слоёв над ним.
 * Навигация как в графических редакторах: Ctrl + колесо меняет масштаб вокруг курсора,
 * пробел, средняя кнопка мыши или инструмент «Рука» двигают сам холст.
 *
 * Холст лежит в центре свободного поля размером с окно вокруг него. Поэтому точку под курсором
 * можно удержать при любом масштабе, а прокрутка не даёт увести холст из окна целиком.
 */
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
  const coordsRef = useRef<HTMLSpanElement>(null);
  const zoomAnchorRef = useRef<ZoomAnchor | null>(null);
  const panRef = useRef<PanGesture | null>(null);
  const spaceHeldRef = useRef(false);
  const viewportRef = useRef<StageSize>({ width: 0, height: 0 });
  const [viewport, setViewport] = useState<StageSize>({ width: 0, height: 0 });
  const [guides, setGuides] = useState<StageGuides>(NO_GUIDES);
  const [paintFailed, setPaintFailed] = useState(false);
  const [handTool, setHandTool] = useState(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [panning, setPanning] = useState(false);

  const { width, height } = document.canvas;
  /** Рука: перетаскивание двигает холст, а не слой */
  const panMode = handTool || spaceHeld;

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
  const boardWidth = Math.max(1, Math.round(width * displayScale));
  const boardHeight = Math.max(1, Math.round(height * displayScale));
  // картинку холста крупнее макета не растягиваем: при масштабе 200% её увеличивает CSS
  const bitmapScale = bitmapScaleFor(
    displayScale,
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

  // окно рабочей области или холст изменились: «Вписать» ставит холст по центру,
  // при своём масштабе холст остаётся на месте, хотя поле вокруг него изменилось вместе с окном
  useLayoutEffect(() => {
    const scroll = scrollRef.current;
    const previous = viewportRef.current;
    viewportRef.current = viewport;
    if (!scroll) return;
    if (zoom === 'fit' || previous.width === 0) {
      centerStage(scroll);
      return;
    }
    scrollStageTo(
      scroll,
      scroll.scrollLeft + viewport.width - previous.width,
      scroll.scrollTop + viewport.height - previous.height,
      viewport,
      { width: boardWidth, height: boardHeight }
    );
  }, [viewport, boardWidth, boardHeight, zoom]);

  /** Меняет масштаб так, чтобы точка (по умолчанию — центр окна) осталась на месте. */
  const zoomBy = (factor: number, point?: { x: number; y: number }) => {
    const canvas = canvasRef.current;
    const scroll = scrollRef.current;
    if (!canvas || !scroll) return;
    const box = canvas.getBoundingClientRect();
    const area = scroll.getBoundingClientRect();
    const clientX = point?.x ?? area.left + scroll.clientWidth / 2;
    const clientY = point?.y ?? area.top + scroll.clientHeight / 2;
    const next = stepZoom(displayScale, factor);
    if (next === displayScale) return;
    zoomAnchorRef.current = {
      x: (clientX - box.left) / displayScale,
      y: (clientY - box.top) / displayScale,
      clientX,
      clientY,
    };
    onZoomChange(next);
  };

  // после пересчёта размеров возвращаем точку-якорь под курсор
  useLayoutEffect(() => {
    const anchor = zoomAnchorRef.current;
    if (!anchor) return;
    zoomAnchorRef.current = null;
    const canvas = canvasRef.current;
    const scroll = scrollRef.current;
    if (!canvas || !scroll) return;
    const box = canvas.getBoundingClientRect();
    scrollStageTo(
      scroll,
      scroll.scrollLeft + box.left + anchor.x * displayScale - anchor.clientX,
      scroll.scrollTop + box.top + anchor.y * displayScale - anchor.clientY,
      viewport,
      { width: boardWidth, height: boardHeight }
    );
  }, [displayScale, viewport, boardWidth, boardHeight]);

  // обработчики клавиш и колеса читают актуальные функции через ссылки: сами слушатели подключены один раз
  const zoomByRef = useRef(zoomBy);
  zoomByRef.current = zoomBy;
  const zoomToRef = useRef<(next: number) => void>(() => undefined);
  zoomToRef.current = (next) => zoomBy(next / displayScale);
  const onZoomChangeRef = useRef(onZoomChange);
  onZoomChangeRef.current = onZoomChange;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  // Ctrl + колесо (и щипок на тачпаде) — масштаб вокруг курсора; под вписанным холстом колесо его не сдвигает.
  // Слушатель нативный: React подключает колесо в пассивном режиме и не даст отменить прокрутку.
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        zoomByRef.current(wheelZoomFactor(event.deltaY), {
          x: event.clientX,
          y: event.clientY,
        });
        return;
      }
      if (zoomRef.current === 'fit') event.preventDefault();
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    const releaseSpace = () => {
      if (!spaceHeldRef.current) return;
      spaceHeldRef.current = false;
      setSpaceHeld(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (keepsNativeKeys(event.target)) return;
      if (event.ctrlKey || event.metaKey) {
        const factor =
          event.key === '+' || event.key === '='
            ? ZOOM_KEY_STEP
            : event.key === '-' || event.key === '_'
              ? 1 / ZOOM_KEY_STEP
              : null;
        if (factor !== null) {
          event.preventDefault();
          zoomByRef.current(factor);
          return;
        }
        if (event.key === '0' || event.key === '1') {
          event.preventDefault();
          if (event.key === '0') onZoomChangeRef.current('fit');
          else zoomToRef.current(1);
        }
        return;
      }
      if (event.altKey || event.code !== 'Space' || event.repeat) return;
      event.preventDefault();
      spaceHeldRef.current = true;
      setSpaceHeld(true);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') releaseSpace();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', releaseSpace);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', releaseSpace);
    };
  }, []);

  const snapTargets = useMemo(
    () => buildSnapTargets(document.canvas, document.layers, selectedLayerId),
    [document, selectedLayerId]
  );
  const outlines = document.layers.filter((layer) => layer.visible && !layer.locked);

  /** Вписанный холст всегда по центру; увеличенный можно вести по окну, но не дальше края. */
  const keepCanvasInView = (scroll: HTMLDivElement) => {
    if (zoom === 'fit') centerStage(scroll);
    else
      scrollStageTo(scroll, scroll.scrollLeft, scroll.scrollTop, viewport, {
        width: boardWidth,
        height: boardHeight,
      });
  };

  const onScroll = () => {
    const scroll = scrollRef.current;
    if (scroll) keepCanvasInView(scroll);
  };

  const onScrollPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    // рука: инструмент, зажатый пробел или средняя кнопка мыши
    const isPan = event.button === 1 || (event.button === 0 && panMode);
    if (!isPan) return;
    event.preventDefault();
    const element = event.currentTarget;
    panRef.current = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      left: element.scrollLeft,
      top: element.scrollTop,
    };
    element.setPointerCapture(event.pointerId);
    setPanning(true);
  };

  const onScrollPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    if (pan && pan.pointerId === event.pointerId) {
      const element = event.currentTarget;
      scrollStageTo(
        element,
        pan.left - (event.clientX - pan.clientX),
        pan.top - (event.clientY - pan.clientY),
        viewport,
        { width: boardWidth, height: boardHeight }
      );
      return;
    }
    // координаты курсора в пикселях макета пишем прямо в узел: перерисовывать холст на каждом движении дорого
    const canvas = canvasRef.current;
    const coords = coordsRef.current;
    if (!canvas || !coords) return;
    const box = canvas.getBoundingClientRect();
    const inside =
      event.clientX >= box.left &&
      event.clientX <= box.right &&
      event.clientY >= box.top &&
      event.clientY <= box.bottom;
    coords.textContent = inside
      ? `${Math.round((event.clientX - box.left) / displayScale)}, ${Math.round((event.clientY - box.top) / displayScale)}`
      : NO_CURSOR;
  };

  const onScrollPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (panRef.current?.pointerId !== event.pointerId) return;
    panRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setPanning(false);
  };

  const onOverlayPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || panMode) return;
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
  // подсказки короткие: в строке состояния рядом координаты, размер макета и масштаб
  const status = picking
    ? 'Пипетка: кликните по холсту, чтобы взять цвет'
    : panMode
      ? 'Рука: перетаскивайте холст. Ctrl + колесо — масштаб.'
      : selected
        ? `${selected.name}: x ${Math.round(selected.x)} · y ${Math.round(selected.y)} · ${Math.round(selected.width)} × ${Math.round(selected.height)}${selected.rotation ? ` · ${Math.round(selected.rotation)}°` : ''}`
        : 'Кликните по слою, чтобы выделить его';
  const waiting = ready.status === 'idle' || ready.status === 'loading';

  return (
    <div className={styles.stage}>
      <StageToolbar
        {...toolbar}
        handTool={handTool}
        onToggleHand={() => setHandTool((prev) => !prev)}
        snapping={snapping}
        picking={picking}
      />

      <div
        ref={scrollRef}
        className={[styles.scroll, panMode ? styles.pan : '', panning ? styles.panning : '']
          .filter(Boolean)
          .join(' ')}
        onScroll={onScroll}
        onPointerDown={onScrollPointerDown}
        onPointerMove={onScrollPointerMove}
        onPointerUp={onScrollPointerEnd}
        onPointerCancel={onScrollPointerEnd}
        onLostPointerCapture={onScrollPointerEnd}
      >
        {/* свободное поле вокруг холста — по размеру окна с каждой стороны */}
        <div
          className={styles.world}
          style={{
            width: boardWidth + viewport.width * 2,
            height: boardHeight + viewport.height * 2,
          }}
        >
          <div
            className={styles.board}
            style={{
              left: viewport.width,
              top: viewport.height,
              width: boardWidth,
              height: boardHeight,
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
                    interactive={!picking && !panMode}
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
      </div>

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
    </div>
  );
}
