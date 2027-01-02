/**
 * Яндекс.Метрика: обёртка над `window.ym` — функцией, которую создаёт код счётчика
 * (https://mc.yandex.ru/metrika/tag.js). Вызовы до загрузки скрипта копятся в очереди
 * и выполняются после загрузки — как в официальном коде счётчика.
 */

type YmMethod = 'init' | 'hit' | 'destruct' | 'params' | 'reachGoal';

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

/**
 * Параметры инициализации. Первые четыре — как в коде счётчика, который Метрика выдаёт
 * по умолчанию; `ecommerce` включает сбор данных электронной коммерции из `window.dataLayer`.
 */
const INIT_OPTIONS = {
  clickmap: true,
  trackLinks: true,
  accurateTrackBounce: true,
  webvisor: true,
  ecommerce: 'dataLayer',
} as const;

/** Валюта сайта: в ней передаются цены товаров и доход целей. */
export const YANDEX_METRIKA_CURRENCY = 'RUB';

/** Параметр визита — по нему в Метрике группируют отчёты и строят сегменты. */
export type YandexMetrikaVisitParams = Record<string, string | number | boolean | null>;

/** Доход цели — Метрика показывает его в отчётах по цели. */
export interface YandexMetrikaGoalParams {
  order_price: number;
  currency: string;
}

/** Счётчик, работающий в текущей загрузке страницы (null — не подключён или отключён). */
let activeCounterId: number | null = null;
let stopTimer: ReturnType<typeof setTimeout> | null = null;
/** Адрес страницы 404, ждущей работающего счётчика. */
let pendingNotFoundPath: string | null = null;
/** Адрес, на который параметр 404 уже отправлен, — от повторной отправки в том же показе. */
let lastNotFoundParamsHref: string | null = null;
/** Параметры визита, заданные до подключения счётчика: уйдут одним вызовом при подключении. */
let pendingVisitParams: YandexMetrikaVisitParams = {};

function parseCounterId(raw: string | null | undefined): number | null {
  const value = raw?.trim();
  return value && /^\d+$/.test(value) ? Number(value) : null;
}

/**
 * Номер счётчика: из профиля компании («Настройки → Компания и бренд») — он у каждого экземпляра свой,
 * а образ frontend один на всех. NEXT_PUBLIC_YANDEX_METRIKA_ID — запасной источник для образов,
 * собранных под конкретный сайт.
 */
export function getYandexMetrikaCounterId(profileValue?: string | null): number | null {
  return parseCounterId(profileValue) ?? parseCounterId(process.env.NEXT_PUBLIC_YANDEX_METRIKA_ID);
}

/** Подключён ли счётчик: пока нет, цели и события адресовать некому. */
export function isYandexMetrikaActive(): boolean {
  return activeCounterId !== null;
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
  flushVisitParams();
  flushNotFoundVisitParams();
  return true;
}

/**
 * Страница 404 показана: визит помечается параметром, чтобы такие визиты было видно
 * в отчёте «Параметры визитов» — сам HTTP-статус Метрика не получает.
 * `path` — pathname без query, чтобы адреса с разными метками группировались.
 */
export function trackYandexMetrikaNotFoundPage(path: string): void {
  pendingNotFoundPath = path;
  flushNotFoundVisitParams();
}

function flushNotFoundVisitParams(): void {
  const path = pendingNotFoundPath;
  // Счётчик ещё не подключён: параметр уйдёт при подключении
  if (!activeCounterId || path == null) return;
  pendingNotFoundPath = null;
  // Пока счётчик не работал, ушли с той страницы (например, из 404 в админке) — помечать нечего
  if (typeof window === 'undefined' || window.location.pathname !== path) return;
  const href = window.location.href;
  if (href === lastNotFoundParamsHref) return;
  lastNotFoundParamsHref = href;
  setYandexMetrikaVisitParams({ 'Страница 404': path });
}

/**
 * Параметры визита — видны в отчёте «Параметры визитов» и пригодны для сегментации.
 * Пока счётчик не работает (ещё не подключён), параметры ждут и уходят одним вызовом
 * при подключении.
 */
export function setYandexMetrikaVisitParams(params: YandexMetrikaVisitParams): void {
  pendingVisitParams = { ...pendingVisitParams, ...params };
  flushVisitParams();
}

function flushVisitParams(): void {
  // Счётчик ещё не подключён: параметры уйдут при подключении
  if (!activeCounterId || Object.keys(pendingVisitParams).length === 0) return;
  const params = pendingVisitParams;
  pendingVisitParams = {};
  getYm()(activeCounterId, 'params', params);
}

/** Показ страницы — при каждом переходе внутри SPA. `url` — абсолютный адрес. */
export function trackYandexMetrikaPageview(counterId: number, url: string): void {
  window.ym?.(counterId, 'hit', url);
}

/**
 * Достижение цели типа «JavaScript-событие»: цель с таким идентификатором создаётся
 * в настройках счётчика Метрики (идентификаторы — в yandex-metrika-goals.ts).
 * Без работающего счётчика вызов пропускается: цель адресована визиту, которого нет.
 */
export function trackYandexMetrikaGoal(goal: string, params?: YandexMetrikaGoalParams): void {
  if (!activeCounterId) return;
  const ym = getYm();
  if (params) {
    ym(activeCounterId, 'reachGoal', goal, params);
  } else {
    ym(activeCounterId, 'reachGoal', goal);
  }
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
    pendingNotFoundPath = null;
    pendingVisitParams = {};
    window.ym?.(counterId, 'destruct');
  }, 0);
}
