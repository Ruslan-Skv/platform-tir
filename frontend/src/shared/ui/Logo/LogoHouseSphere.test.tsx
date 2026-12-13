/**
 * Домик-сфера: когда включается анимация. Само расписание показов и движение точек
 * проверены в houseSphereEngine.test — здесь только условия компонента: устройство
 * (курсор или тач), «уменьшить движение» и видимость домика. Стили-модуль в jest
 * не транслируется, поэтому видно лишь то, что компонент делает с разметкой: пока
 * идёт анимация, слой точек открыт.
 */
import { render } from '@testing-library/react';

import { LogoHouseSphere } from './LogoHouseSphere';
import { HOUSE_SPHERE_GRID, HOUSE_SPHERE_TIMING, LOGO_SQUARES } from './houseSphereEngine';

// Объявление функцией: jest поднимает jest.mock выше остальных строк, фабрика должна видеть её сразу
function mockCssProxy() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

jest.mock('./Logo.module.css', mockCssProxy);

const FINE_POINTER = '(hover: hover) and (pointer: fine)';
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

/** Media-запросы, которые выполняются на «устройстве» страницы. */
let matchingQueries = new Set<string>();

/** Устройство: desktop — с курсором, phone — тач без наведения. */
type Device = 'desktop' | 'phone';

function useDevice(device: Device) {
  matchingQueries = new Set(device === 'desktop' ? [FINE_POINTER] : []);
}

const FRAME_SECONDS = 1 / 60;

/** Очередь кадров requestAnimationFrame. */
const frames = new Map<number, FrameRequestCallback>();
let lastFrameId = 0;

/** Один кадр: компонент получает текущее время — как timestamp колбэка в браузере. */
function runFrame() {
  const queued = [...frames.values()];
  frames.clear();
  const time = performance.now();
  for (const callback of queued) callback(time);
}

/** Прогон времени: каждые 1/60 с срабатывают таймеры, затем кадр анимации. */
function advance(seconds: number) {
  for (let time = 0; time < seconds; time += FRAME_SECONDS) {
    jest.advanceTimersByTime(FRAME_SECONDS * 1000);
    runFrame();
  }
}

/** Идёт ли анимация: слой точек открыт, пока домик не вернулся в покой. */
const isAnimating = (layer: SVGGElement) => layer.style.display === 'inline';

/** Прогон до начала показа по расписанию; ближайший — не дальше, чем через showEvery. */
function advanceToShow(layer: SVGGElement) {
  for (let waited = 0; !isAnimating(layer) && waited < HOUSE_SPHERE_TIMING.showEvery + 1; ) {
    advance(FRAME_SECONDS);
    waited += FRAME_SECONDS;
  }
  return isAnimating(layer);
}

/** Домик в логотипе и элементы, которыми управляет анимация: слой точек и область наведения.
  `hidden` — домик скрыт (например, десктопная шапка на телефоне). */
function renderHouse({ hidden = false } = {}) {
  const { container } = render(
    <svg data-hidden={hidden || undefined}>
      <LogoHouseSphere squareClassNames={['a', 'b', 'c', 'd']} />
    </svg>
  );
  return {
    layer: container.querySelector('g.houseParticles') as SVGGElement,
    hitArea: container.querySelector('path.houseHitArea') as SVGPathElement,
  };
}

/** Курсор (или палец) пришёл на домик: PointerEvent в jsdom нет — тип указателя задаём сами. */
function pointerEnter(hitArea: Element, pointerType: 'touch' | 'mouse') {
  const event = new Event('pointerenter');
  Object.defineProperty(event, 'pointerType', { value: pointerType });
  hitArea.dispatchEvent(event);
}

beforeAll(() => {
  jest.useFakeTimers();
  // В jsdom нет ни matchMedia, ни requestAnimationFrame — устройство и кадры ведём сами
  window.matchMedia = (query) =>
    ({ matches: matchingQueries.has(query), media: query }) as MediaQueryList;
  window.requestAnimationFrame = (callback) => {
    frames.set(++lastFrameId, callback);
    return lastFrameId;
  };
  window.cancelAnimationFrame = (id) => {
    frames.delete(id);
  };
  // Раскладку jsdom не считает: видимый домик имеет ширину, скрытый — нет
  jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: Element
  ) {
    return { width: this.closest('[data-hidden]') ? 0 : 100 } as DOMRect;
  });
});

afterAll(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

beforeEach(() => {
  useDevice('desktop');
});

describe('LogoHouseSphere', () => {
  it('на телефоне — без курсора — сфера показывается по расписанию и складывается', () => {
    useDevice('phone');
    const { layer } = renderHouse();
    expect(isAnimating(layer)).toBe(false);

    expect(advanceToShow(layer)).toBe(true);
    const dots = layer.querySelectorAll('path');
    expect(dots).toHaveLength(LOGO_SQUARES.length * HOUSE_SPHERE_GRID ** 2);
    dots.forEach((dot) => expect(dot.getAttribute('d')).toMatch(/^M/));

    // Показ кончился — точки вернулись в квадраты, слой закрыт
    advance(HOUSE_SPHERE_TIMING.showDuration + 2);
    expect(isAnimating(layer)).toBe(false);

    // Следующий показ приходит по расписанию
    expect(advanceToShow(layer)).toBe(true);
  });

  it('на телефоне касание домика сферу не включает — только показы по расписанию', () => {
    useDevice('phone');
    const { layer, hitArea } = renderHouse();

    // «Наведение» на тач-устройстве залипает после тапа — наведением не считается ничто
    pointerEnter(hitArea, 'touch');
    expect(isAnimating(layer)).toBe(false);
    pointerEnter(hitArea, 'mouse');
    expect(isAnimating(layer)).toBe(false);
  });

  it('на десктопе сферу включает курсор, но не касание тач-экрана', () => {
    const { layer, hitArea } = renderHouse();

    pointerEnter(hitArea, 'touch');
    expect(isAnimating(layer)).toBe(false);

    pointerEnter(hitArea, 'mouse');
    expect(isAnimating(layer)).toBe(true);
  });

  it('показ достаётся только видимому домику: скрытый остаётся в покое', () => {
    const visible = renderHouse();
    const hidden = renderHouse({ hidden: true });

    expect(advanceToShow(visible.layer)).toBe(true);
    expect(isAnimating(hidden.layer)).toBe(false);
  });

  it.each<[string, Device]>([
    ['на десктопе', 'desktop'],
    ['на телефоне', 'phone'],
  ])('при системном «уменьшить движение» анимации нет %s', (_, device) => {
    useDevice(device);
    matchingQueries.add(REDUCED_MOTION);
    const { layer, hitArea } = renderHouse();

    pointerEnter(hitArea, 'mouse');
    expect(isAnimating(layer)).toBe(false);

    advance(HOUSE_SPHERE_TIMING.showEvery + 1);
    expect(isAnimating(layer)).toBe(false);
  });
});
