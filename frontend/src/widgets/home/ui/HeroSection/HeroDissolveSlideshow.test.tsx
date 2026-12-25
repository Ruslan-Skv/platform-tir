/**
 * Слайд-шоу «распад на пиксели»: когда начинается переход, что показано в покое и во время
 * перехода и какие есть запасные пути. Движение квадратиков проверено в heroDissolveEngine.test,
 * здесь отрисовка подменена: видно только, рисует ли компонент. Стили-модуль в jest не
 * транслируется, поэтому классы приходят своими именами. Кадры и таймеры ведём сами: каждые
 * 1/60 с срабатывают таймеры, затем кадр анимации.
 */
import { act, render } from '@testing-library/react';

import { createRef } from 'react';

import { type HeroDissolveHandle, HeroDissolveSlideshow } from './HeroDissolveSlideshow';
import { drawDissolve } from './heroDissolveCanvas';
import { HERO_DISSOLVE } from './heroDissolveEngine';

// Объявление функцией: jest поднимает jest.mock выше остальных строк, фабрика должна видеть её сразу
function mockCssProxy() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

jest.mock('./HeroSection.module.css', mockCssProxy);
// Растр на 15 тысяч квадратиков здесь не нужен — считаем только кадры
jest.mock('./heroDissolveCanvas', () => ({
  ...jest.requireActual<typeof import('./heroDissolveCanvas')>('./heroDissolveCanvas'),
  drawDissolve: jest.fn(),
}));

/** Сколько кадров с квадратиками нарисовано. */
const framesDrawn = () => jest.mocked(drawDissolve).mock.calls.length;

const SLIDES = [
  { id: '1', imageUrl: '/slides/a.jpg' },
  { id: '2', imageUrl: '/slides/b.jpg' },
  { id: '3', imageUrl: '/slides/c.jpg' },
];
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
/** Перекрытие без анимации (FADE_MS в компоненте). */
const FADE_SECONDS = 0.5;
const FRAME_SECONDS = 1 / 60;
/** Фото стоит в покое calmSeconds после окончания перехода — до начала следующего. */
const CALM_SECONDS = HERO_DISSOLVE.calmSeconds;
/** Переход с запасом укладывается в это время. */
const TRANSITION_SECONDS = 3.5;

// jsdom сериализует background-image с кавычками
const urlOf = (name: string) => `url("${name}")`;

/** Media-запросы, которые выполняются на «устройстве» страницы. */
let matchingQueries = new Set<string>();
/** Есть ли у страницы 2D-контекст. */
let contextAvailable = true;
/** Адреса, которые «не загружаются». */
const failingImages = new Set<string>();
let pageHidden = false;

const frames = new Map<number, FrameRequestCallback>();
let lastFrameId = 0;

function runFrame() {
  const queued = [...frames.values()];
  frames.clear();
  const time = performance.now();
  for (const callback of queued) callback(time);
}

/** Дать обещаниям (загрузка картинок, подготовка плана) выполниться. */
const flushMicrotasks = async () => {
  for (let tick = 0; tick < 12; tick += 1) await Promise.resolve();
};

/** Прогон времени: каждые 1/60 с срабатывают таймеры, затем кадр анимации. */
async function advance(seconds: number) {
  await act(async () => {
    for (let time = 0; time < seconds; time += FRAME_SECONDS) {
      jest.advanceTimersByTime(FRAME_SECONDS * 1000);
      runFrame();
      await flushMicrotasks();
    }
  });
}

/** Идти по кадрам, пока условие не выполнится (не дольше limitSeconds); дождались — true. */
async function advanceUntil(condition: () => boolean, limitSeconds: number) {
  let seconds = 0;
  while (!condition() && seconds < limitSeconds) {
    await advance(FRAME_SECONDS);
    seconds += FRAME_SECONDS;
  }
  return condition();
}

function createFakeContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = {
    canvas,
    globalAlpha: 1,
    fillStyle: '#000000',
    imageSmoothingEnabled: false,
    imageSmoothingQuality: 'low',
    setTransform: jest.fn(),
    clearRect: jest.fn(),
    drawImage: jest.fn(),
    // Растр в четыре пикселя: рисовать в него компонент не будет — отрисовка подменена
    createImageData: () => ({ data: new Uint8ClampedArray(16) }) as ImageData,
    // Любая картинка «красная»: цвет пикселей здесь не важен
    getImageData: (_x: number, _y: number, width: number, height: number) => {
      const data = new Uint8ClampedArray(width * height * 4);
      // Любая картинка «красная»: цвет квадратиков здесь не важен
      new Uint32Array(data.buffer).fill(0xff3c3cb4);
      return { data } as ImageData;
    },
  };
  return context as unknown as CanvasRenderingContext2D;
}

/** Картинка в jsdom не грузится: «загружаем» её сами следующим микротиком. */
class FakeImage {
  naturalWidth = 800;
  naturalHeight = 800;
  decoding = '';
  crossOrigin?: string;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private address = '';

  get src() {
    return this.address;
  }

  set src(value: string) {
    this.address = value;
    void Promise.resolve().then(() =>
      failingImages.has(value) ? this.onerror?.() : this.onload?.()
    );
  }
}

beforeAll(() => {
  jest.useFakeTimers();
  window.matchMedia = (query) =>
    ({ matches: matchingQueries.has(query), media: query }) as MediaQueryList;
  window.requestAnimationFrame = (callback) => {
    frames.set(++lastFrameId, callback);
    return lastFrameId;
  };
  window.cancelAnimationFrame = (id) => {
    frames.delete(id);
  };
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => pageHidden });
  (globalThis as { Image: unknown }).Image = FakeImage;
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement
  ) {
    return contextAvailable ? createFakeContext(this) : null;
  } as unknown as typeof HTMLCanvasElement.prototype.getContext);
  // Рамка слайд-шоу — квадрат 400×400
  jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: Element
  ) {
    return { left: 0, top: 0, width: 400, height: 400, right: 400, bottom: 400 } as DOMRect;
  });
});

afterAll(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

beforeEach(() => {
  matchingQueries = new Set();
  contextAvailable = true;
  failingImages.clear();
  pageHidden = false;
  jest.mocked(drawDissolve).mockClear();
});

/** Рамка слайд-шоу как в HeroSection: canvas и фото лежат внутри неё. */
function renderSlideshow({
  slides = SLIDES,
  reducedMotion = false,
  canvas = true,
}: { slides?: typeof SLIDES; reducedMotion?: boolean; canvas?: boolean } = {}) {
  matchingQueries = new Set(reducedMotion ? [REDUCED_MOTION] : []);
  contextAvailable = canvas;
  const boxRef = createRef<HTMLDivElement | null>();
  const onChange = jest.fn();
  const handle = createRef<HeroDissolveHandle>();
  const utils = render(
    <div data-testid="box" ref={boxRef}>
      <HeroDissolveSlideshow ref={handle} slides={slides} boxRef={boxRef} onChange={onChange} />
    </div>
  );
  const canvasElement = utils.container.querySelector('canvas') as HTMLCanvasElement;
  return {
    ...utils,
    handle,
    onChange,
    /** Canvas виден — идёт переход. */
    isAnimating: () => canvasElement.className.includes('dissolveCanvasActive'),
    /** Фото в рамке. */
    shownImage: () => canvasElement.nextElementSibling?.style.backgroundImage,
    /** Слой «новое фото поверх старого» для перехода без анимации. */
    fadeLayers: () => utils.container.querySelectorAll('[class*="dissolveFrameFade"]'),
  };
}

describe('HeroDissolveSlideshow', () => {
  it('в покое показывает первое фото и ничего не рисует', async () => {
    const { shownImage, isAnimating, onChange } = renderSlideshow();

    await advance(CALM_SECONDS - 0.5);
    expect(shownImage()).toBe(urlOf('/slides/a.jpg'));
    expect(isAnimating()).toBe(false);
    expect(framesDrawn()).toBe(0);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('canvas покрывает рамку слайд-шоу — пиксели живут внутри неё', () => {
    const { container } = renderSlideshow();
    const canvasElement = container.querySelector('canvas') as HTMLCanvasElement;

    // Положение и размер задаёт класс, в разметке — только размер растра
    expect(canvasElement.getAttribute('style')).toBeNull();
    expect([canvasElement.width, canvasElement.height]).toEqual([400, 400]);
  });

  it('после calmSeconds в покое фото начинает рассыпаться: рисуются пиксели, активный слайд меняется сразу', async () => {
    const { shownImage, isAnimating, onChange } = renderSlideshow();

    await advance(CALM_SECONDS - 0.2);
    expect(isAnimating()).toBe(false);

    await advance(0.4);
    expect(isAnimating()).toBe(true);
    // В рамке ещё исходное фото — оно скрыто, пока его заменяет canvas
    expect(shownImage()).toBe(urlOf('/slides/a.jpg'));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(1);
    expect(framesDrawn()).toBeGreaterThan(0);
  });

  it('к концу перехода показывает новое фото целым, прячет canvas и снова не рисует', async () => {
    const { shownImage, isAnimating, onChange } = renderSlideshow();

    await advance(CALM_SECONDS + TRANSITION_SECONDS);
    expect(shownImage()).toBe(urlOf('/slides/b.jpg'));
    expect(isAnimating()).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(1);

    const drawn = framesDrawn();
    await advance(1);
    expect(framesDrawn()).toBe(drawn);
  });

  it('следующая смена — через calmSeconds после окончания перехода, не раньше', async () => {
    const { onChange, isAnimating } = renderSlideshow();
    // Первый переход: начался после calmSeconds покоя и закончился — canvas спрятан
    expect(await advanceUntil(isAnimating, CALM_SECONDS + 0.5)).toBe(true);
    expect(await advanceUntil(() => !isAnimating(), TRANSITION_SECONDS)).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);

    // После окончания — снова calmSeconds покоя: за 0,3 с до срока следующей смены её ещё нет
    await advance(CALM_SECONDS - 0.3);
    expect(onChange).toHaveBeenCalledTimes(1);
    await advance(0.6);
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenLastCalledWith(2);
  });

  it('автосмена идёт по кругу', async () => {
    const { shownImage, onChange } = renderSlideshow();

    // Три перехода: покой + переход, три раза
    await advance(CALM_SECONDS * 3 + TRANSITION_SECONDS * 3 + 1);
    expect(onChange.mock.calls).toEqual([[1], [2], [0]]);
    expect(shownImage()).toBe(urlOf('/slides/a.jpg'));
  });

  it('goTo переводит к выбранному слайду, а автосмена ждёт окончания перехода', async () => {
    const { handle, shownImage, onChange, isAnimating } = renderSlideshow();
    await advance(1);

    act(() => handle.current?.goTo(2));
    await advance(0.4);
    expect(onChange).toHaveBeenLastCalledWith(2);
    expect(isAnimating()).toBe(true);

    // Переход по клику закончился — показан выбранный слайд
    expect(await advanceUntil(() => !isAnimating(), TRANSITION_SECONDS)).toBe(true);
    expect(shownImage()).toBe(urlOf('/slides/c.jpg'));
    expect(onChange).toHaveBeenCalledTimes(1);

    // После окончания — снова calmSeconds покоя: за 0,3 с до срока следующей смены её ещё нет
    await advance(CALM_SECONDS - 0.3);
    expect(onChange).toHaveBeenCalledTimes(1);
    await advance(0.6);
    expect(onChange).toHaveBeenLastCalledWith(0);
  });

  it('goTo на текущий слайд ничего не делает, во время перехода — тоже', async () => {
    const { handle, shownImage, onChange } = renderSlideshow();
    await advance(1);

    act(() => handle.current?.goTo(0));
    act(() => handle.current?.goTo(7));
    await advance(0.5);
    expect(onChange).not.toHaveBeenCalled();

    act(() => handle.current?.goTo(1));
    await advance(0.3);
    expect(onChange).toHaveBeenLastCalledWith(1);
    act(() => handle.current?.goTo(2));
    await advance(TRANSITION_SECONDS);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(shownImage()).toBe(urlOf('/slides/b.jpg'));
  });

  it('при системном «уменьшить движение» фото просто перекрываются, без пикселей', async () => {
    const { container, shownImage, isAnimating, fadeLayers, onChange } = renderSlideshow({
      reducedMotion: true,
    });

    await advance(CALM_SECONDS + 0.2);
    expect(isAnimating()).toBe(false);
    expect(framesDrawn()).toBe(0);
    expect(onChange).toHaveBeenLastCalledWith(1);
    // Старое фото ещё в рамке, новое проявляется поверх него
    expect(shownImage()).toBe(urlOf('/slides/a.jpg'));
    const fading = container.querySelector('[class*="dissolveFrameFade"]') as HTMLElement;
    expect(fading.style.backgroundImage).toBe(urlOf('/slides/b.jpg'));

    await advance(FADE_SECONDS + 0.2);
    expect(shownImage()).toBe(urlOf('/slides/b.jpg'));
    expect(fadeLayers()).toHaveLength(0);
  });

  it('без canvas фото перекрываются так же, как при «уменьшить движение»', async () => {
    const { shownImage, isAnimating, fadeLayers, onChange } = renderSlideshow({ canvas: false });

    await advance(CALM_SECONDS + 0.2);
    expect(isAnimating()).toBe(false);
    expect(fadeLayers()).toHaveLength(1);
    await advance(FADE_SECONDS + 0.2);
    expect(shownImage()).toBe(urlOf('/slides/b.jpg'));
    expect(onChange).toHaveBeenLastCalledWith(1);
  });

  it('если картинку не удалось загрузить — перекрытие вместо распада', async () => {
    failingImages.add('/slides/b.jpg');
    const { shownImage, isAnimating, fadeLayers } = renderSlideshow();

    await advance(CALM_SECONDS + 0.2);
    expect(isAnimating()).toBe(false);
    expect(fadeLayers()).toHaveLength(1);
    await advance(FADE_SECONDS + 0.2);
    expect(shownImage()).toBe(urlOf('/slides/b.jpg'));
  });

  it('скрытой вкладке переходы не нужны: идущий завершается сразу, автосмена стоит', async () => {
    const { shownImage, isAnimating, onChange } = renderSlideshow();

    await advance(CALM_SECONDS + 0.5);
    expect(isAnimating()).toBe(true);

    await act(async () => {
      pageHidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(isAnimating()).toBe(false);
    expect(shownImage()).toBe(urlOf('/slides/b.jpg'));

    await advance(CALM_SECONDS * 2);
    expect(onChange).toHaveBeenCalledTimes(1);

    // Вернулись на вкладку — автосмена продолжается
    await act(async () => {
      pageHidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await advance(CALM_SECONDS + 0.4);
    expect(onChange).toHaveBeenLastCalledWith(2);
  });

  it('один слайд — фото показано, переходов нет', async () => {
    const { handle, shownImage, isAnimating, onChange } = renderSlideshow({ slides: [SLIDES[0]] });

    await advance(CALM_SECONDS * 2);
    act(() => handle.current?.goTo(0));
    await advance(1);
    expect(shownImage()).toBe(urlOf('/slides/a.jpg'));
    expect(isAnimating()).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('после размонтирования ничего не рисует и не переключает', async () => {
    const { unmount, onChange } = renderSlideshow();
    await advance(CALM_SECONDS + 0.5);

    unmount();
    const drawn = framesDrawn();
    await advance(CALM_SECONDS * 2);
    expect(framesDrawn()).toBe(drawn);
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
