'use client';

import {
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { clamp } from '../../lib/color-utils';
import {
  type StageZoom,
  ZOOM_GLIDE_MS,
  ZOOM_KEY_STEP,
  glideZoom,
  isGlideStep,
  isWheelNotch,
  stepZoom,
  wheelZoomFactor,
} from '../../lib/stage-zoom';
import styles from './CanvasStage.module.css';

/** Поля вокруг содержимого, которые оставляет «Вписать» */
const STAGE_PADDING_CSS_PX = 16;
/** Масштаб, пока рабочая область не измерена */
const INITIAL_FIT_SCALE = 0.1;
/**
 * Столько содержимого должно оставаться в окне: дальше прокрутка не уходит,
 * чтобы доску нельзя было потерять в свободном поле вокруг неё
 */
const MIN_VISIBLE_CSS_PX = 48;
/**
 * Доля содержимого доски, которая должна остаться под курсором при изменении масштаба.
 * Доля, а не пиксели: размер доски на экране округляется, и в долях это не влияет на точность.
 */
interface ZoomAnchor {
  fx: number;
  fy: number;
  clientX: number;
  clientY: number;
}
/** Плавный переход масштаба от одного значения к соседнему — кадр за кадром */
interface ZoomGlide {
  frame: number;
  from: number;
  target: number;
  startedAt: number;
  /** Масштаб, который переход передал наружу последним */
  applied: number;
}
interface PanGesture {
  pointerId: number;
  clientX: number;
  clientY: number;
  left: number;
  top: number;
}

export interface StageSize {
  width: number;
  height: number;
}

export interface StagePoint {
  x: number;
  y: number;
}

/** Что видит содержимое доски */
export interface CanvasStageView {
  /** Экранных пикселей на пиксель содержимого */
  scale: number;
  /** Рука: перетаскивание двигает рабочее поле — содержимое не должно реагировать на мышь */
  panMode: boolean;
}

/** Что получает строка состояния под рабочей областью */
export interface CanvasStageFooter {
  /** Масштаб на экране при «Вписать» */
  fitScale: number;
  /** Изменить масштаб в несколько раз относительно текущего, вокруг центра окна */
  zoomBy: (factor: number) => void;
  panMode: boolean;
}

export interface CanvasStageProps {
  zoom: StageZoom;
  onZoomChange: (zoom: StageZoom) => void;
  /** Размер содержимого в его собственных пикселях */
  content: StageSize;
  /** Инструмент «Рука» включён */
  handTool: boolean;
  /** Над рабочей областью — панель инструментов */
  toolbar?: ReactNode;
  /** Под рабочей областью — например строка состояния с масштабом */
  footer?: (api: CanvasStageFooter) => ReactNode;
  /** Дополнительный класс доски — фон и тень содержимого */
  boardClassName?: string;
  /** Курсор над рабочей областью: координаты в пикселях содержимого, null — мимо доски */
  onCursorMove?: (point: StagePoint | null) => void;
  children: (view: CanvasStageView) => ReactNode;
}

/** Прокрутка в заданное место — но так, чтобы часть содержимого осталась в окне. */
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

/** Доска по центру окна: она в середине свободного поля, остаётся докрутить до этой середины. */
function centerStage(scroll: HTMLDivElement) {
  const left = (scroll.scrollWidth - scroll.clientWidth) / 2;
  const top = (scroll.scrollHeight - scroll.clientHeight) / 2;
  if (Math.abs(scroll.scrollLeft - left) < 0.5 && Math.abs(scroll.scrollTop - top) < 0.5) return;
  scroll.scrollLeft = left;
  scroll.scrollTop = top;
}

/** Фокус в поле ввода: клавиши нужны ему самому. */
function inEditable(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    Boolean(target.closest('input, textarea, select, [contenteditable="true"]'))
  );
}

/**
 * Фокус в окне, открытом поверх поля, — клавиши принадлежат окну.
 * Само поле может лежать в окне (редактор в модалке) — его собственное окно не помеха.
 */
function inOtherDialog(target: EventTarget | null, scope: HTMLElement | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const dialog = target.closest('[role="dialog"]');
  return Boolean(dialog && !(scope && dialog.contains(scope)));
}

/** Пробел и так нажимает кнопку или ссылку в фокусе — перехватывать нельзя. */
function isPressable(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && Boolean(target.closest('button, a, [role="button"]'));
}

/** В системе включено «уменьшить движение» — масштаб меняется сразу, без плавного перехода. */
function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Рабочая область графического редактора: доска с содержимым в центре свободного поля.
 * Навигация как в графических редакторах: Ctrl + колесо меняет масштаб вокруг курсора,
 * пробел, средняя кнопка мыши или инструмент «Рука» двигают само поле.
 *
 * Содержимое лежит в центре поля размером с окно вокруг него. Поэтому точку под курсором
 * можно удержать при любом масштабе, а прокрутка не даёт увести доску из окна целиком.
 */
export function CanvasStage({
  zoom,
  onZoomChange,
  content,
  handTool,
  toolbar,
  footer,
  boardClassName,
  onCursorMove,
  children,
}: CanvasStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const zoomAnchorRef = useRef<ZoomAnchor | null>(null);
  const panRef = useRef<PanGesture | null>(null);
  const spaceHeldRef = useRef(false);
  const viewportRef = useRef<StageSize>({ width: 0, height: 0 });
  const [viewport, setViewport] = useState<StageSize>({ width: 0, height: 0 });
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [panning, setPanning] = useState(false);
  /** Рука: перетаскивание двигает поле, а не содержимое */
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

  // содержимого нет (снимок ещё не добавлен) — вписывать нечего: доска остаётся точкой по центру
  const fitScale =
    viewport.width > 0 && viewport.height > 0 && content.width > 0 && content.height > 0
      ? Math.max(
          0.01,
          Math.min(
            (viewport.width - STAGE_PADDING_CSS_PX * 2) / content.width,
            (viewport.height - STAGE_PADDING_CSS_PX * 2) / content.height
          )
        )
      : INITIAL_FIT_SCALE;
  /** Экранных пикселей на пиксель содержимого */
  const displayScale = zoom === 'fit' ? fitScale : zoom;
  const boardWidth = Math.max(1, Math.round(content.width * displayScale));
  const boardHeight = Math.max(1, Math.round(content.height * displayScale));

  // окно рабочей области или содержимое изменились: «Вписать» ставит доску по центру,
  // при своём масштабе доска остаётся на месте, хотя поле вокруг неё изменилось вместе с окном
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

  // шаги масштаба читают актуальные значения через ссылки: их вызывают слушатели, подключённые один раз,
  // и кадры плавного перехода между отрисовками
  const displayScaleRef = useRef(displayScale);
  displayScaleRef.current = displayScale;
  const onZoomChangeRef = useRef(onZoomChange);
  onZoomChangeRef.current = onZoomChange;
  /** Идущий плавный переход масштаба либо null */
  const glideRef = useRef<ZoomGlide | null>(null);

  const stopGlide = () => {
    const glide = glideRef.current;
    if (!glide) return;
    cancelAnimationFrame(glide.frame);
    glideRef.current = null;
  };

  /** Ставит масштаб, удерживая точку (по умолчанию — центр окна) на месте. */
  const applyZoom = (next: number, point?: StagePoint) => {
    const board = boardRef.current;
    const scroll = scrollRef.current;
    if (!board || !scroll) return;
    const box = board.getBoundingClientRect();
    const area = scroll.getBoundingClientRect();
    const clientX = point?.x ?? area.left + scroll.clientLeft + scroll.clientWidth / 2;
    const clientY = point?.y ?? area.top + scroll.clientTop + scroll.clientHeight / 2;
    zoomAnchorRef.current = {
      fx: (clientX - box.left) / box.width,
      fy: (clientY - box.top) / box.height,
      clientX,
      clientY,
    };
    onZoomChangeRef.current(next);
  };

  /** Ведёт масштаб от текущего значения к цели: кадр за кадром, с удержанием точки. */
  const startGlide = (target: number, point?: StagePoint) => {
    const glide: ZoomGlide = {
      frame: 0,
      from: displayScaleRef.current,
      target,
      startedAt: performance.now(),
      applied: displayScaleRef.current,
    };
    glideRef.current = glide;
    const tick = (now: number) => {
      // переход остановлен или заменён новым шагом
      if (glideRef.current !== glide) return;
      const done = now - glide.startedAt >= ZOOM_GLIDE_MS;
      const value = done
        ? target
        : glideZoom(glide.from, target, (now - glide.startedAt) / ZOOM_GLIDE_MS);
      if (done) glideRef.current = null;
      if (value !== glide.applied) {
        glide.applied = value;
        applyZoom(value, point);
      }
      if (!done) glide.frame = requestAnimationFrame(tick);
    };
    glide.frame = requestAnimationFrame(tick);
  };

  /**
   * Меняет масштаб в несколько раз. Небольшой шаг — колесо, кнопки, клавиши — идёт плавно;
   * новый шаг во время перехода сдвигает цель дальше, и движение не прерывается.
   */
  const zoomBy = (factor: number, point?: StagePoint, glide = true) => {
    const running = glideRef.current;
    const current = running ? running.applied : displayScaleRef.current;
    const target = stepZoom(running ? running.target : current, factor);
    if (target === (running ? running.target : current)) return;
    stopGlide();
    if (glide && isGlideStep(factor) && !prefersReducedMotion()) startGlide(target, point);
    else applyZoom(target, point);
  };

  // после пересчёта размеров возвращаем точку-якорь под курсор.
  // Начало доски берём из неё самой (её прямоугольник + текущая прокрутка, прочитанные в один момент):
  // у окна рабочей области рамка и дробное положение дают расхождение с доской на долю пикселя
  useLayoutEffect(() => {
    const anchor = zoomAnchorRef.current;
    if (!anchor) return;
    zoomAnchorRef.current = null;
    const board = boardRef.current;
    const scroll = scrollRef.current;
    if (!board || !scroll) return;
    const box = board.getBoundingClientRect();
    scrollStageTo(
      scroll,
      scroll.scrollLeft + box.left - anchor.clientX + anchor.fx * boardWidth,
      scroll.scrollTop + box.top - anchor.clientY + anchor.fy * boardHeight,
      viewport,
      { width: boardWidth, height: boardHeight }
    );
  }, [displayScale, viewport, boardWidth, boardHeight]);

  // обработчики клавиш и колеса читают актуальные функции через ссылки: сами слушатели подключены один раз
  const zoomByRef = useRef(zoomBy);
  zoomByRef.current = zoomBy;
  const zoomToRef = useRef<(next: number) => void>(() => undefined);
  zoomToRef.current = (next) => zoomBy(next / displayScaleRef.current);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  // масштаб задан со стороны («Вписать» из списка, Ctrl + 0) — идущий плавный переход больше не нужен.
  // Проверка в layout-эффекте: она выполняется в самом обновлении, до следующего кадра перехода
  useLayoutEffect(() => {
    const glide = glideRef.current;
    if (glide && zoom !== glide.applied) stopGlide();
  }, [zoom]);

  useEffect(() => stopGlide, []);

  // Ctrl + колесо (и щипок на тачпаде) — масштаб вокруг курсора; под вписанной доской колесо её не сдвигает.
  // Слушатель нативный: React подключает колесо в пассивном режиме и не даст отменить прокрутку.
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        // щипок и тачпад — непрерывный жест: масштаб идёт за пальцем, без плавного перехода;
        // деления колеса мыши, наоборот, ведутся плавно
        zoomByRef.current(
          wheelZoomFactor(event.deltaY, event.deltaMode),
          { x: event.clientX, y: event.clientY },
          isWheelNotch(event.deltaY, event.deltaMode)
        );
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
      if (inEditable(event.target) || inOtherDialog(event.target, stageRef.current)) return;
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
      if (event.altKey || event.code !== 'Space' || event.repeat || isPressable(event.target)) {
        return;
      }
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

  const onCursorMoveRef = useRef(onCursorMove);
  onCursorMoveRef.current = onCursorMove;

  /** Вписанная доска всегда по центру; увеличенную можно вести по окну, но не дальше края. */
  const keepBoardInView = (scroll: HTMLDivElement) => {
    if (zoom === 'fit') centerStage(scroll);
    else
      scrollStageTo(scroll, scroll.scrollLeft, scroll.scrollTop, viewport, {
        width: boardWidth,
        height: boardHeight,
      });
  };

  const onScroll = () => {
    const scroll = scrollRef.current;
    if (scroll) keepBoardInView(scroll);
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
    // координаты курсора в пикселях содержимого пишет тот, кому они нужны (строка состояния)
    const report = onCursorMoveRef.current;
    if (!report) return;
    const board = boardRef.current;
    if (!board) return;
    const box = board.getBoundingClientRect();
    const inside =
      event.clientX >= box.left &&
      event.clientX <= box.right &&
      event.clientY >= box.top &&
      event.clientY <= box.bottom;
    report(
      inside
        ? {
            x: (event.clientX - box.left) / displayScale,
            y: (event.clientY - box.top) / displayScale,
          }
        : null
    );
  };

  const onScrollPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (panRef.current?.pointerId !== event.pointerId) return;
    panRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setPanning(false);
  };

  return (
    <div ref={stageRef} className={styles.stage}>
      {toolbar}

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
        {/* свободное поле вокруг доски — по размеру окна с каждой стороны */}
        <div
          className={styles.world}
          style={{
            width: boardWidth + viewport.width * 2,
            height: boardHeight + viewport.height * 2,
          }}
        >
          <div
            ref={boardRef}
            className={[styles.board, boardClassName ?? ''].filter(Boolean).join(' ')}
            style={{
              left: viewport.width,
              top: viewport.height,
              width: boardWidth,
              height: boardHeight,
            }}
          >
            {children({ scale: displayScale, panMode })}
          </div>
        </div>
      </div>

      {footer?.({ fitScale, zoomBy, panMode })}
    </div>
  );
}
