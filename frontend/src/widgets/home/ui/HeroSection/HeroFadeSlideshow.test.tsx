/**
 * Слайд-шоу «плавное перекрытие»: какие фото лежат в стопке и когда активное меняется. Само
 * перекрытие — CSS-переход (HeroSection.module.css), в jest он не выполняется: видно только,
 * какой слой активен. Стили-модуль в jest не транслируется, поэтому классы приходят своими
 * именами. Таймеры ведём сами.
 */
import { act, render } from '@testing-library/react';

import { createRef } from 'react';

import { HERO_FADE, type HeroFadeHandle, HeroFadeSlideshow } from './HeroFadeSlideshow';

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

const SLIDES = [
  { id: '1', imageUrl: '/slides/a.jpg' },
  { id: '2', imageUrl: '/slides/b.jpg' },
  { id: '3', imageUrl: '/slides/c.jpg' },
];
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
/** Переход, а затем покой — до начала следующей смены (с). */
const CYCLE_SECONDS = HERO_FADE.fadeSeconds + HERO_FADE.calmSeconds;

// jsdom сериализует background-image с кавычками
const urlOf = (name: string) => `url("${name}")`;

/** Media-запросы, которые выполняются на «устройстве» страницы. */
let matchingQueries = new Set<string>();
let pageHidden = false;

beforeAll(() => {
  jest.useFakeTimers();
  window.matchMedia = (query) =>
    ({ matches: matchingQueries.has(query), media: query }) as MediaQueryList;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => pageHidden });
});

afterAll(() => {
  jest.useRealTimers();
});

beforeEach(() => {
  matchingQueries = new Set();
  pageHidden = false;
});

/** Прогон времени (с). */
const advance = async (seconds: number) => {
  await act(async () => {
    jest.advanceTimersByTime(seconds * 1000);
  });
};

function renderSlideshow({ slides = SLIDES, reducedMotion = false } = {}) {
  matchingQueries = new Set(reducedMotion ? [REDUCED_MOTION] : []);
  const boxRef = createRef<HTMLDivElement | null>();
  const onChange = jest.fn();
  const handle = createRef<HeroFadeHandle>();
  const utils = render(
    <div ref={boxRef}>
      <HeroFadeSlideshow ref={handle} slides={slides} boxRef={boxRef} onChange={onChange} />
    </div>
  );
  const box = utils.container.firstElementChild as HTMLElement;
  const layers = () => [...box.children] as HTMLElement[];
  return {
    ...utils,
    handle,
    onChange,
    /** Номер активного фото. */
    active: () => layers().findIndex((layer) => layer.className.includes('fadeLayerActive')),
    /** Адреса фото в стопке. */
    images: () => layers().map((layer) => layer.style.backgroundImage),
  };
}

describe('HeroFadeSlideshow', () => {
  it('все фото лежат стопкой, активно первое', () => {
    const { active, images, onChange } = renderSlideshow();

    expect(images()).toEqual([
      urlOf('/slides/a.jpg'),
      urlOf('/slides/b.jpg'),
      urlOf('/slides/c.jpg'),
    ]);
    expect(active()).toBe(0);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('смена начинается через покой после окончания перехода — не раньше, и идёт по кругу', async () => {
    const { active, onChange } = renderSlideshow();

    await advance(CYCLE_SECONDS - 0.5);
    expect(active()).toBe(0);
    await advance(0.6);
    expect(active()).toBe(1);
    expect(onChange).toHaveBeenLastCalledWith(1);

    await advance(CYCLE_SECONDS - 0.5);
    expect(active()).toBe(1);
    await advance(0.6);
    expect(active()).toBe(2);

    await advance(CYCLE_SECONDS + 0.3);
    expect(active()).toBe(0);
    expect(onChange.mock.calls).toEqual([[1], [2], [0]]);
  });

  it('goTo сразу показывает выбранный слайд, и покой отсчитывается заново', async () => {
    const { handle, active, onChange } = renderSlideshow();
    await advance(1);

    act(() => handle.current?.goTo(2));
    expect(active()).toBe(2);
    expect(onChange).toHaveBeenLastCalledWith(2);

    await advance(CYCLE_SECONDS - 0.5);
    expect(onChange).toHaveBeenCalledTimes(1);
    await advance(0.6);
    expect(active()).toBe(0);
    expect(onChange).toHaveBeenLastCalledWith(0);
  });

  it('goTo на текущий слайд и за пределами списка ничего не делает', async () => {
    const { handle, active, onChange } = renderSlideshow();

    act(() => handle.current?.goTo(0));
    act(() => handle.current?.goTo(7));
    act(() => handle.current?.goTo(-1));
    await advance(0.5);
    expect(active()).toBe(0);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('при системном «уменьшить движение» смена мгновенная, а покой тот же', async () => {
    const { active } = renderSlideshow({ reducedMotion: true });

    await advance(HERO_FADE.calmSeconds - 0.3);
    expect(active()).toBe(0);
    await advance(0.6);
    expect(active()).toBe(1);
  });

  it('скрытой вкладке смена не нужна, вернулись — покой отсчитывается заново', async () => {
    const { active } = renderSlideshow();
    await advance(CYCLE_SECONDS - 1);

    await act(async () => {
      pageHidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await advance(CYCLE_SECONDS * 2);
    expect(active()).toBe(0);

    await act(async () => {
      pageHidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await advance(CYCLE_SECONDS - 0.5);
    expect(active()).toBe(0);
    await advance(0.6);
    expect(active()).toBe(1);
  });

  it('один слайд — фото показано, смен нет', async () => {
    const { handle, images, active, onChange } = renderSlideshow({ slides: [SLIDES[0]] });

    await advance(CYCLE_SECONDS * 2);
    act(() => handle.current?.goTo(0));
    expect(images()).toEqual([urlOf('/slides/a.jpg')]);
    expect(active()).toBe(0);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('после размонтирования ничего не переключает', async () => {
    const { unmount, onChange } = renderSlideshow();
    await advance(CYCLE_SECONDS + 0.3);

    unmount();
    await advance(CYCLE_SECONDS * 2);
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
