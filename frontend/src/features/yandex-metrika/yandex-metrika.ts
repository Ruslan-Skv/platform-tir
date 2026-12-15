/**
 * Яндекс.Метрика: обёртка над `window.ym` — функцией, которую создаёт код счётчика
 * (https://mc.yandex.ru/metrika/tag.js). Вызовы до загрузки скрипта копятся в очереди
 * и выполняются после загрузки — как в официальном коде счётчика.
 */

type YmMethod = 'init' | 'hit' | 'destruct';

type Ym = ((counterId: number, method: YmMethod, ...args: unknown[]) => void) & {
  /** Очередь вызовов до загрузки tag.js. */
  a?: unknown[][];
  /** Момент подключения счётчика. */
  l?: number;
};

declare global {
  interface Window {
    ym?: Ym;
  }
}

/** Параметры инициализации — как в коде счётчика, который Метрика выдаёт по умолчанию. */
const INIT_OPTIONS = {
  clickmap: true,
  trackLinks: true,
  accurateTrackBounce: true,
  webvisor: true,
};

/** Счётчик, работающий в текущей загрузке страницы (null — не подключён или отключён). */
let activeCounterId: number | null = null;
let stopTimer: ReturnType<typeof setTimeout> | null = null;

/** Номер счётчика из NEXT_PUBLIC_YANDEX_METRIKA_ID; пустой или некорректный — счётчик выключен. */
export function getYandexMetrikaCounterId(): number | null {
  const raw = process.env.NEXT_PUBLIC_YANDEX_METRIKA_ID?.trim();
  return raw && /^\d+$/.test(raw) ? Number(raw) : null;
}

/** Очередь вызовов до загрузки tag.js — как в официальном коде счётчика. */
function getYm(): Ym {
  if (window.ym) return window.ym;
  const ym = ((...args: unknown[]) => {
    (ym.a ??= []).push(args);
  }) as Ym;
  ym.l = Date.now();
  window.ym = ym;
  return ym;
}

/**
 * Подключает счётчик. Повторный вызов в пределах загрузки страницы ничего не делает.
 * Возвращает true, если счётчик подключён сейчас: первый показ он отправляет сам,
 * вручную отправляются только переходы внутри SPA.
 */
export function startYandexMetrika(counterId: number): boolean {
  if (stopTimer) {
    clearTimeout(stopTimer);
    stopTimer = null;
  }
  if (activeCounterId === counterId) return false;
  activeCounterId = counterId;
  getYm()(counterId, 'init', INIT_OPTIONS);
  return true;
}

/** Показ страницы — при каждом переходе внутри SPA. `url` — абсолютный адрес. */
export function trackYandexMetrikaPageview(counterId: number, url: string): void {
  window.ym?.(counterId, 'hit', url);
}

/**
 * Отключает счётчик, когда публичная часть исчезла из DOM: загруженный tag.js иначе
 * продолжал бы писать страницу (например, админку, в которую ушли без перезагрузки).
 * Отложено на тик — при переходе между публичными страницами счётчик подключается снова
 * и отменяет отключение.
 */
export function stopYandexMetrika(counterId: number): void {
  if (activeCounterId !== counterId) return;
  stopTimer = setTimeout(() => {
    stopTimer = null;
    activeCounterId = null;
    window.ym?.(counterId, 'destruct');
  }, 0);
}
