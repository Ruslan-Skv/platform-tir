'use client';

import React, {
  type RefObject,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

import { publicUploadUrl } from '@/shared/lib/public-upload-url';

import styles from './HeroSection.module.css';
import {
  type DissolveColors,
  type DissolveRaster,
  type DissolveView,
  type LoadedImage,
  MAX_DPR,
  buildDissolveColors,
  createDissolveRaster,
  drawDissolve,
  loadSlideImage,
  samplePhotoColors,
} from './heroDissolveCanvas';
import {
  type DissolvePlan,
  HERO_DISSOLVE,
  buildDissolveGrid,
  buildDissolvePlan,
  containRect,
  dissolveFrameRect,
} from './heroDissolveEngine';

/** Перекрытие без анимации (мс) — столько же идёт dissolveFrameFade в HeroSection.module.css. */
const FADE_MS = 500;
/** Пауза между кадрами больше этой (вкладка была в фоне) — переход завершаем сразу, без рывка. */
const MAX_FRAME_GAP_MS = 250;

export interface HeroDissolveHandle {
  /** Перейти к слайду с распадом. Во время перехода и на текущем слайде игнорируется. */
  goTo: (index: number) => void;
}

interface HeroDissolveSlideshowProps {
  slides: { id: string; imageUrl: string }[];
  /** Рамка слайд-шоу (HeroSection) — по ней считаются фото и canvas. */
  boxRef: RefObject<HTMLDivElement | null>;
  /** Активный слайд — в начале каждого перехода. */
  onChange: (index: number) => void;
}

type Phase =
  /** Фото рассыпается: хрустящая картинка скрыта, пиксели рисует canvas. */
  | { kind: 'dissolve'; to: number }
  /** Хрустящее фото нового слайда проявляется поверх собравшихся пикселей. */
  | { kind: 'settle'; to: number }
  /** Без анимации: новое фото проявляется поверх старого. */
  | { kind: 'fade'; to: number };

type Running =
  | {
      kind: 'dissolve';
      plan: DissolvePlan;
      colors: DissolveColors;
      raster: DissolveRaster;
      target: number;
      startedAt: number;
      revealed: boolean;
    }
  | { kind: 'fade'; target: number };

/**
 * Слайд-шоу «распад на пиксели»: фото стоит в покое calmSeconds, затем мягко трескается на
 * плитки, и из его пикселей собирается следующее (математика — в heroDissolveEngine). В покое
 * фото показывается обычным фоном и ничего не рисуется; пиксели рисует canvas только во время
 * перехода. Точки под слайдами переключают слайды — goTo.
 *
 * Без анимации — простым перекрытием: при системном «уменьшить движение», без canvas
 * или когда картинку не удалось прочитать. Скрытой вкладке и блоку за экраном переходы не нужны.
 */
export const HeroDissolveSlideshow = forwardRef<HeroDissolveHandle, HeroDissolveSlideshowProps>(
  function HeroDissolveSlideshow({ slides, boxRef, onChange }, ref) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const onChangeRef = useRef(onChange);
    const goToRef = useRef<((index: number) => void) | null>(null);
    const [index, setIndex] = useState(0);
    const [phase, setPhase] = useState<Phase | null>(null);

    const urls = slides.map((slide) => publicUploadUrl(slide.imageUrl));
    const urlKey = urls.join('\n');
    const canvasActive = phase?.kind === 'dissolve' || phase?.kind === 'settle';

    useEffect(() => {
      onChangeRef.current = onChange;
    }, [onChange]);

    useImperativeHandle(ref, () => ({ goTo: (target) => goToRef.current?.(target) }), []);

    useEffect(() => {
      const box = boxRef.current;
      const canvas = canvasRef.current;
      if (!box || !canvas || urls.length <= 1) return;
      // Набор слайдов сменился — показываем первый
      setIndex(0);
      setPhase(null);

      const context = canvas.getContext('2d');
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
      const scratch = document.createElement('canvas');
      const images = new Map<string, Promise<LoadedImage | null>>();

      let disposed = false;
      let inView = true;
      let view: DissolveView | null = null;
      let plan: DissolvePlan | null = null;
      let planKey = '';
      // Номер последнего запроса плана: ответ более раннего запроса не применяется
      let planRequest = 0;
      let colors: DissolveColors | null = null;
      let raster: DissolveRaster | null = null;
      let running: Running | null = null;
      // Куда идти, когда всё готово; null — пути нет
      let pending: number | null = null;
      let current = 0;
      let frameId = 0;
      let lastFrameAt = 0;
      let timerId = 0;
      let fadeTimerId = 0;

      const isActive = () => inView && !document.hidden;
      const canDissolve = () => context !== null && raster !== null && !reducedMotion.matches;

      const loadImage = (url: string) => {
        let loading = images.get(url);
        if (!loading) {
          loading = loadSlideImage(url).catch(() => null);
          images.set(url, loading);
        }
        return loading;
      };

      const clearCanvas = () => {
        if (!context) return;
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.clearRect(0, 0, canvas.width, canvas.height);
      };

      /** Следующий переход пойдёт к слайду за текущим: картинка и план должны быть готовы заранее. */
      const warmUpNext = () => {
        void prepare((current + 1) % urls.length);
      };

      const finish = (active: Running) => {
        if (running !== active) return;
        running = null;
        cancelAnimationFrame(frameId);
        clearTimeout(fadeTimerId);
        clearCanvas();
        current = active.target;
        pending = null;
        setIndex(active.target);
        setPhase(null);
        warmUpNext();
        scheduleAuto();
      };

      /** Canvas покрывает рамку слайд-шоу — квадратики живут внутри неё и не выходят за края фото. */
      const measure = () => {
        // Canvas меняет размер и очищается — текущий переход завершаем сразу
        if (running) finish(running);
        const boxRect = box.getBoundingClientRect();
        const side = Math.min(boxRect.width, boxRect.height);
        if (side <= 0) return;
        const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
        canvas.width = Math.round(side * dpr);
        canvas.height = Math.round(side * dpr);
        raster = context ? createDissolveRaster(context) : null;
        view = { box: side, dpr };
        plan = null;
      };

      /** Готовит переход current → target: ждёт картинки, считает сетку и цвета пикселей. */
      const prepare = async (target: number): Promise<'ready' | 'failed' | 'wait'> => {
        if (!view) return 'wait';
        const fromIndex = current;
        const startedView = view;
        const request = ++planRequest;
        const key = `${fromIndex}:${target}:${startedView.box}:${startedView.dpr}`;
        if (plan && planKey === key) return 'ready';
        const [from, to] = await Promise.all([loadImage(urls[fromIndex]), loadImage(urls[target])]);
        // Пока грузились картинки, могли смениться раскладка, текущий слайд или сам запрос
        // (позднейший план перезаписал бы нужный) — этот план не подходит
        if (disposed || request !== planRequest || fromIndex !== current || view !== startedView) {
          return 'wait';
        }
        if (!from || !to) return 'failed';

        const frame = dissolveFrameRect(view.box);
        const fromRect = containRect(from, frame);
        const toRect = containRect(to, frame);
        const grid = buildDissolveGrid([fromRect, toRect]);
        const fromColors = samplePhotoColors(scratch, from, grid, fromRect);
        const toColors = samplePhotoColors(scratch, to, grid, toRect);
        if (!fromColors || !toColors) return 'failed';

        const nextPlan = buildDissolvePlan(
          { rect: fromRect, colors: fromColors },
          { rect: toRect, colors: toColors },
          grid
        );
        plan = nextPlan;
        colors = buildDissolveColors(nextPlan);
        planKey = key;
        return 'ready';
      };

      const startDissolve = (target: number) => {
        if (!context || !plan || !colors || !raster || !view) return;
        const active: Running = {
          kind: 'dissolve',
          plan,
          colors,
          raster,
          target,
          startedAt: performance.now(),
          revealed: false,
        };
        running = active;
        plan = null;
        colors = null;
        pending = null;
        onChangeRef.current?.(target);
        setPhase({ kind: 'dissolve', to: target });
        // Первый кадр — сразу: под ещё хрустящим фото уже стоит мозаика
        drawDissolve(context, active.plan, active.colors, view, 0, raster);
        lastFrameAt = 0;
        frameId = requestAnimationFrame(tick);
      };

      const tick = (now: number) => {
        const active = running;
        if (!active || active.kind !== 'dissolve') return;
        if (lastFrameAt && now - lastFrameAt > MAX_FRAME_GAP_MS) {
          finish(active);
          return;
        }
        lastFrameAt = now;
        const time = (now - active.startedAt) / 1000;
        if (context && view) {
          drawDissolve(context, active.plan, active.colors, view, time, active.raster);
        }

        if (!active.revealed && time >= active.plan.revealAt) {
          active.revealed = true;
          current = active.target;
          setIndex(active.target);
          setPhase({ kind: 'settle', to: active.target });
        }
        if (time >= active.plan.doneAt) {
          finish(active);
          return;
        }
        frameId = requestAnimationFrame(tick);
      };

      const startFade = (target: number) => {
        pending = null;
        if (target === current) return;
        const active: Running = { kind: 'fade', target };
        running = active;
        onChangeRef.current?.(target);
        setPhase({ kind: 'fade', to: target });
        fadeTimerId = window.setTimeout(() => finish(active), FADE_MS + 50);
      };

      /** Отложенный переход: когда блок на виду, а картинки и план готовы. */
      const startPending = () => {
        const target = pending;
        if (disposed || target === null || running || !isActive()) return;
        if (!canDissolve()) {
          startFade(target);
          return;
        }
        void prepare(target).then((state) => {
          if (disposed || pending !== target || running || !isActive()) return;
          if (state === 'ready') startDissolve(target);
          else if (state === 'failed') startFade(target);
        });
      };

      /** Автосмена: следующая начинается через calmSeconds после окончания перехода. */
      const scheduleAuto = () => {
        clearTimeout(timerId);
        if (disposed || running || !isActive()) return;
        timerId = window.setTimeout(() => {
          pending = (current + 1) % urls.length;
          startPending();
        }, HERO_DISSOLVE.calmSeconds * 1000);
      };

      const goTo = (target: number) => {
        if (target < 0 || target >= urls.length || target === current || running) return;
        pending = target;
        startPending();
      };
      goToRef.current = goTo;

      const handleActiveChange = () => {
        if (isActive()) {
          // Блок снова на виду: доводим отложенный переход, а если его нет — заново отсчитываем покой
          if (pending !== null) startPending();
          else {
            warmUpNext();
            scheduleAuto();
          }
          return;
        }
        // Скрытой вкладке и блоку за экраном переход не нужен
        clearTimeout(timerId);
        if (running) finish(running);
      };

      const handleResize = () => {
        measure();
        handleActiveChange();
      };

      const handleMotionChange = () => {
        if (reducedMotion.matches && running?.kind === 'dissolve') finish(running);
      };

      const observer =
        typeof IntersectionObserver === 'undefined'
          ? null
          : new IntersectionObserver(([entry]) => {
              inView = entry?.isIntersecting ?? true;
              handleActiveChange();
            });
      observer?.observe(box);
      const resizeObserver =
        typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(handleResize);
      resizeObserver?.observe(box);
      window.addEventListener('resize', handleResize);
      document.addEventListener('visibilitychange', handleActiveChange);
      reducedMotion.addEventListener?.('change', handleMotionChange);

      measure();
      void loadImage(urls[0]);
      warmUpNext();
      scheduleAuto();

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(timerId);
        clearTimeout(fadeTimerId);
        observer?.disconnect();
        resizeObserver?.disconnect();
        window.removeEventListener('resize', handleResize);
        document.removeEventListener('visibilitychange', handleActiveChange);
        reducedMotion.removeEventListener?.('change', handleMotionChange);
        goToRef.current = null;
      };
      // urls пересоздаётся каждый рендер — зависимость идёт строкой адресов
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [boxRef, urlKey]);

    return (
      <>
        <canvas
          ref={canvasRef}
          className={
            canvasActive
              ? `${styles.dissolveCanvas} ${styles.dissolveCanvasActive}`
              : styles.dissolveCanvas
          }
          aria-hidden
        />
        <div
          className={`${styles.dissolveFrame} ${phase?.kind === 'dissolve' ? styles.dissolveFrameHidden : ''}`}
          style={{ backgroundImage: `url(${urls[index]})` }}
        />
        {phase?.kind === 'fade' && (
          <div
            className={`${styles.dissolveFrame} ${styles.dissolveFrameFade}`}
            style={{ backgroundImage: `url(${urls[phase.to]})` }}
          />
        )}
      </>
    );
  }
);
