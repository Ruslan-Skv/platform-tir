/**
 * Счётчик Метрики без загрузки tag.js: вызовы копятся в очереди `window.ym`, которую ведёт
 * официальная заглушка. Скрипт заменён заглушкой — проверяем только адрес.
 */
import { cleanup, render } from '@testing-library/react';

import { trackYandexMetrikaNotFoundPage } from '@/shared/lib/yandex-metrika';

import { YandexMetrika } from './index';

const COUNTER_ID = 12345;

const INIT_CALL = [
  COUNTER_ID,
  'init',
  {
    clickmap: true,
    trackLinks: true,
    accurateTrackBounce: true,
    webvisor: true,
    ecommerce: 'dataLayer',
  },
];

const mockState = {
  pathname: '/',
  search: '',
};

const mockScriptProps: Array<Record<string, unknown>> = [];

jest.mock('next/navigation', () => ({
  usePathname: () => mockState.pathname,
  useSearchParams: () => new URLSearchParams(mockState.search),
}));

jest.mock(
  'next/script',
  () =>
    function MockScript(props: Record<string, unknown>) {
      mockScriptProps.push(props);
      return null;
    }
);

/** Вызовы, накопленные в очереди `window.ym`. */
function ymCalls(): unknown[][] {
  return window.ym?.a ?? [];
}

beforeEach(() => {
  jest.useFakeTimers();
  delete window.ym;
  window.history.replaceState(null, '', '/');
  mockState.pathname = '/';
  mockState.search = '';
  mockScriptProps.length = 0;
  process.env.NEXT_PUBLIC_YANDEX_METRIKA_ID = String(COUNTER_ID);
});

afterEach(() => {
  // Размонтирование лишь планирует отключение счётчика — даём таймеру сработать,
  // чтобы следующий тест начинался с неподключённым счётчиком.
  cleanup();
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
});

describe('YandexMetrika', () => {
  it('без номера счётчика ничего не подключает', () => {
    delete process.env.NEXT_PUBLIC_YANDEX_METRIKA_ID;

    const { container } = render(<YandexMetrika />);

    expect(container).toBeEmptyDOMElement();
    expect(window.ym).toBeUndefined();
    expect(mockScriptProps).toHaveLength(0);
  });

  it('на адресах админки не запускается — в том числе на странице 404 внутри /admin', () => {
    window.history.replaceState(null, '', '/admin/unknown-page');

    render(<YandexMetrika />);

    expect(ymCalls()).toEqual([]);
    expect(mockScriptProps).toHaveLength(0);
  });

  it('подключает счётчик: инициализация, скрипт Метрики; первый показ отправляет сам счётчик', () => {
    render(<YandexMetrika />);

    expect(ymCalls()).toEqual([INIT_CALL]);
    expect(mockScriptProps).toEqual([
      expect.objectContaining({
        id: 'yandex-metrika',
        src: 'https://mc.yandex.ru/metrika/tag.js',
        strategy: 'afterInteractive',
      }),
    ]);
  });

  it('отправляет показ при каждом переходе внутри приложения', () => {
    const { rerender } = render(<YandexMetrika />);
    const origin = window.location.origin;

    mockState.pathname = '/catalog/products/doors';
    mockState.search = 'page=2';
    rerender(<YandexMetrika />);

    mockState.search = '';
    rerender(<YandexMetrika />);

    expect(ymCalls()).toEqual([
      INIT_CALL,
      [COUNTER_ID, 'hit', `${origin}/catalog/products/doors?page=2`],
      [COUNTER_ID, 'hit', `${origin}/catalog/products/doors`],
    ]);
  });

  it('отключает счётчик, когда публичная часть исчезает из DOM, и подключает заново при возврате', () => {
    const { unmount } = render(<YandexMetrika />);

    unmount();
    expect(ymCalls()).toHaveLength(1);
    jest.runOnlyPendingTimers();
    expect(ymCalls()[1]).toEqual([COUNTER_ID, 'destruct']);

    render(<YandexMetrika />);
    expect(ymCalls()[2]).toEqual(INIT_CALL);
  });

  it('при переходе на другую публичную страницу работает дальше — без отключения и повторной инициализации', () => {
    const { unmount } = render(<YandexMetrika />);

    // Новая страница монтируется в том же коммите — раньше, чем сработает таймер отключения
    unmount();
    mockState.pathname = '/auth/privacy-policy';
    render(<YandexMetrika />);
    jest.runOnlyPendingTimers();

    expect(ymCalls()).toEqual([
      INIT_CALL,
      [COUNTER_ID, 'hit', `${window.location.origin}/auth/privacy-policy`],
    ]);
  });
});

describe('параметр визита для страницы 404', () => {
  it('страница 404 при работающем счётчике — параметр отправлен с адресом страницы', () => {
    window.history.replaceState(null, '', '/blog/no-such-post?utm_source=test');
    render(<YandexMetrika />);

    trackYandexMetrikaNotFoundPage('/blog/no-such-post');

    expect(ymCalls()).toEqual([
      INIT_CALL,
      [COUNTER_ID, 'params', { 'Страница 404': '/blog/no-such-post' }],
    ]);
  });

  it('счётчик подключился позже страницы 404 — параметр уходит при подключении', () => {
    window.history.replaceState(null, '', '/product/no-such');
    trackYandexMetrikaNotFoundPage('/product/no-such');
    expect(window.ym).toBeUndefined();

    render(<YandexMetrika />);

    expect(ymCalls()).toEqual([
      INIT_CALL,
      [COUNTER_ID, 'params', { 'Страница 404': '/product/no-such' }],
    ]);
  });

  it('на обычных страницах параметр не отправляется', () => {
    render(<YandexMetrika />);

    expect(ymCalls()).toEqual([INIT_CALL]);
  });

  it('404 в админке не помечает визит — счётчик там не работает', () => {
    window.history.replaceState(null, '', '/admin/unknown-page');
    render(<YandexMetrika />);
    trackYandexMetrikaNotFoundPage('/admin/unknown-page');

    // Оттуда ушли на публичную страницу без перезагрузки
    window.history.replaceState(null, '', '/');
    render(<YandexMetrika />);

    expect(ymCalls()).toEqual([INIT_CALL]);
  });

  it('тот же показ страницы 404 не отправляет параметр дважды', () => {
    window.history.replaceState(null, '', '/photo/no-such');
    render(<YandexMetrika />);

    trackYandexMetrikaNotFoundPage('/photo/no-such');
    trackYandexMetrikaNotFoundPage('/photo/no-such');

    expect(ymCalls().filter((call) => call[1] === 'params')).toHaveLength(1);
  });
});
