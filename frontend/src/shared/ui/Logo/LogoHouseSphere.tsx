'use client';

import { useEffect, useRef } from 'react';

import styles from './Logo.module.css';
import {
  HOUSE_SILHOUETTE_PATH,
  type HouseSphereSample,
  type HouseSphereShow,
  LOGO_SQUARES,
  advanceHouseSphere,
  buildHouseSphereParticles,
  createHouseSphereMotion,
  houseSphereFrame,
  isHouseSphereAtRest,
  isHouseSquareSealed,
  nextHouseSphereShow,
  sampleHouseSphere,
  setHouseSphereHover,
  setHouseSphereShow,
} from './houseSphereEngine';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
/** Максимальный шаг анимации: после паузы (скрытая вкладка, долгий кадр) точки не прыгают. */
const MAX_FRAME_SECONDS = 0.05;

/**
 * Момент (с), от которого отсчитывается расписание показов сферы. Домиков в шапке несколько,
 * и шапка может смениться (обычная → липкая): расписание задаёт первый из них, остальные
 * идут по нему же — показы не сдвигаются и не начинаются заново.
 */
let pageShowsStartAt: number | null = null;

/**
 * Показы сферы без наведения — по расписанию страницы (nextHouseSphereShow): `onShow`
 * вызывается в начале каждого показа с моментом (с), когда этот показ заканчивается.
 * Возвращает очистку таймера.
 */
function subscribeHouseSphereShows(onShow: (until: number) => void): () => void {
  if (pageShowsStartAt === null) pageShowsStartAt = performance.now() / 1000;
  const startedAt = pageShowsStartAt;
  let timer: ReturnType<typeof setTimeout>;

  /** Ждёт начала показа `show`; если его окно уже открылось — сработает сразу. */
  const wait = (show: HouseSphereShow) => {
    timer = setTimeout(
      () => {
        onShow(startedAt + show.until);
        // Следующий показ — после того, как закончится этот
        wait(nextHouseSphereShow(show.until));
      },
      (startedAt + show.from - performance.now() / 1000) * 1000
    );
  };

  wait(nextHouseSphereShow(performance.now() / 1000 - startedAt));
  return () => clearTimeout(timer);
}

type LogoHouseSphereProps = {
  /** Классы цвета квадратов (Logo.module.css): жёлтый, зелёный, синий, акцентный. */
  squareClassNames: readonly string[];
};

/**
 * Цветные квадраты домика, которые оживают при наведении на домик: трескаются на плитки,
 * разлетаются точками и собираются во вращающуюся сферу, а когда курсор уходит — сфера
 * тормозит и точки складываются обратно в квадраты (математика — в houseSphereEngine).
 * Та же сфера регулярно показывается без наведения — по расписанию страницы
 * (HOUSE_SPHERE_TIMING: первый показ через несколько секунд после загрузки, дальше
 * периодически), и так же складывается.
 *
 * Точки двигаются напрямую по requestAnimationFrame, без ре-рендера React. В покое остаются
 * обычные квадраты. Наведение работает только при настоящем курсоре — на тач-устройствах
 * сфера показывается только по расписанию, а при системном «уменьшить движение» её нет вовсе.
 */
export function LogoHouseSphere({ squareClassNames }: LogoHouseSphereProps) {
  const squaresRef = useRef<SVGGElement>(null);
  const layerRef = useRef<SVGGElement>(null);
  const hitAreaRef = useRef<SVGPathElement>(null);

  useEffect(() => {
    const squares = squaresRef.current;
    const layer = layerRef.current;
    const hitArea = hitAreaRef.current;
    if (!squares || !layer || !hitArea) return;

    // Наведение включает сферу только при настоящем курсоре: на тач-устройствах «наведение»
    // залипает после тапа. Показы по расписанию идут на любом устройстве, включая телефоны.
    // При системном «уменьшить движение» логотип везде остаётся статичным.
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const isAllowed = () => !reducedMotion.matches;
    const canHover = () => finePointer.matches && isAllowed();
    if (!isAllowed()) return;

    const particles = buildHouseSphereParticles();
    const motion = createHouseSphereMotion(particles.length, LOGO_SQUARES.length);
    const fills = Array.from(squares.children) as SVGRectElement[];

    // Дальние точки бледнее — рисуем их отдельным слоем под ближними.
    const backLayer = document.createElementNS(SVG_NAMESPACE, 'g');
    const frontLayer = document.createElementNS(SVG_NAMESPACE, 'g');
    const nodes = particles.map((particle) => {
      const node = document.createElementNS(SVG_NAMESPACE, 'path');
      node.setAttribute('class', squareClassNames[particle.squareIndex]);
      return node;
    });
    layer.append(backLayer, frontLayer);

    const sample: HouseSphereSample = { path: '', opacity: 1, front: true };
    let frameId = 0;
    let running = false;
    let previousTime: number | null = null;

    const render = () => {
      // Заливка квадрата гаснет, пока он трескается: под цельными плитками она закрывает
      // стыки между ними, поэтому переход «квадрат → плитки» не заметен
      motion.squares.forEach((square, index) => {
        fills[index].setAttribute('opacity', (1 - square.crack).toFixed(2));
      });

      const frame = houseSphereFrame(motion.spin);
      particles.forEach((particle, index) => {
        const node = nodes[index];
        // Квадрат снова целый и закрыт заливкой — его плитки не нужны
        if (isHouseSquareSealed(motion, particle.squareIndex)) {
          if (!node.hasAttribute('display')) node.setAttribute('display', 'none');
          return;
        }
        node.removeAttribute('display');
        sampleHouseSphere(
          particle,
          motion.particles[index],
          motion.squares[particle.squareIndex].crack,
          frame,
          sample
        );
        node.setAttribute('d', sample.path);
        node.setAttribute('opacity', sample.opacity.toFixed(2));
        const targetLayer = sample.front ? frontLayer : backLayer;
        if (node.parentNode !== targetLayer) targetLayer.appendChild(node);
      });
    };

    const stop = () => {
      running = false;
      cancelAnimationFrame(frameId);
      // Точки снова сложились в квадраты — возвращаем обычную разметку
      layer.style.display = '';
      fills.forEach((fill) => fill.removeAttribute('opacity'));
    };

    const tick = (time: number) => {
      const now = time / 1000;
      const dt = previousTime === null ? 0 : Math.min(now - previousTime, MAX_FRAME_SECONDS);
      previousTime = now;

      // Страховка на случай, когда pointerleave не придёт: домик скрылся (шапка сменилась
      // на мобильную) или наведение стало недоступно
      if (motion.hovering && (!canHover() || !hitArea.matches(':hover'))) {
        setHouseSphereHover(motion, false, now);
      }

      advanceHouseSphere(motion, now, dt);
      render();

      if (isHouseSphereAtRest(motion)) {
        stop();
        return;
      }
      frameId = requestAnimationFrame(tick);
    };

    const start = () => {
      if (running) return;
      running = true;
      previousTime = null;
      // Плитки встают ровно на квадраты, и стыки между ними закрыты заливкой
      // квадратов — переход незаметен
      layer.style.display = 'inline';
      render();
      frameId = requestAnimationFrame(tick);
    };

    const onEnter = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || !canHover()) return;
      setHouseSphereHover(motion, true, performance.now() / 1000);
      start();
    };

    const onLeave = () => {
      if (!motion.hovering) return;
      const now = performance.now() / 1000;
      // Доводим точки до текущего момента, чтобы разворот начался без сдвига назад
      advanceHouseSphere(motion, now, 0);
      setHouseSphereHover(motion, false, now);
    };

    hitArea.addEventListener('pointerenter', onEnter);
    hitArea.addEventListener('pointerleave', onLeave);

    // Показы сферы по расписанию страницы — без наведения. Скрытому домику (мобильная
    // шапка на десктопе) и вкладке в фоне показ не нужен
    const stopShows = subscribeHouseSphereShows((until) => {
      if (document.hidden || hitArea.getBoundingClientRect().width === 0) return;
      setHouseSphereShow(motion, until, performance.now() / 1000);
      start();
    });

    return () => {
      cancelAnimationFrame(frameId);
      stopShows();
      hitArea.removeEventListener('pointerenter', onEnter);
      hitArea.removeEventListener('pointerleave', onLeave);
      layer.replaceChildren();
      layer.style.display = '';
      fills.forEach((fill) => fill.removeAttribute('opacity'));
    };
  }, [squareClassNames]);

  return (
    <g>
      <g ref={squaresRef} className={styles.houseSquares}>
        {LOGO_SQUARES.map((square, index) => (
          <rect
            key={index}
            width={square.width}
            height={square.height}
            x={square.x}
            y={square.y}
            className={squareClassNames[index]}
            rx={square.radius}
            ry={square.radius}
          />
        ))}
      </g>
      {/* Слой точек: заполняется вручную, скрыт, пока домик в покое */}
      <g ref={layerRef} className={styles.houseParticles} />
      <path ref={hitAreaRef} d={HOUSE_SILHOUETTE_PATH} className={styles.houseHitArea} />
    </g>
  );
}
