/** Масштаб холста: «вписать» целиком либо доля от натуральной величины (1 — 100%) */
export type StageZoom = 'fit' | number;

/** Масштаб, меньше которого холст уже не рассмотреть */
export const ZOOM_MIN = 0.05;
export const ZOOM_MAX = 8;
/** Готовые значения в списке масштаба */
export const ZOOM_PRESETS: readonly number[] = [0.25, 0.5, 0.75, 1, 1.5, 2, 4];
/** Во столько раз меняется масштаб за одно нажатие Ctrl + «+» / «−» и кнопку «−» / «+» — как у масштаба страницы в браузере */
export const ZOOM_KEY_STEP = 1.1;
/**
 * Во столько раз меняет масштаб одно деление колеса мыши. Крупнее — и масштаб прыгает
 * сразу на несколько процентов; мельче — и большим масштабом не добраться.
 */
export const ZOOM_WHEEL_STEP = 1.08;

/** Длительность плавного перехода масштаба к соседнему значению, мс */
export const ZOOM_GLIDE_MS = 140;
/**
 * Плавно меняются только небольшие шаги — колесо, кнопки, клавиши. Крупный скачок
 * (готовое значение из списка, точный процент) делается сразу: вести его плавно —
 * значит несколько раз подряд перерисовать холст на разных разрешениях.
 */
export const ZOOM_GLIDE_MAX_FACTOR = 1.25;

const CUSTOM_VALUE = 'custom';
/** Колесо со свободным ходом не должно прыгать по масштабу скачками */
const MAX_WHEEL_DELTA = 400;
/** Сдвиг колеса в пикселях, с которого одно событие — целое деление колеса мыши */
const WHEEL_NOTCH_DELTA = 50;
/** Стандартное деление колеса мыши: три строки по его настройке в системе */
const WHEEL_NOTCH_LINES = 3;
const WHEEL_NOTCH_PIXELS = 100;
/** Мелкие сдвиги колеса: во столько раз меняется масштаб на каждый пиксель сдвига */
const WHEEL_FINE_SENSITIVITY = 0.002;
/** Ступени, в которых рисуется картинка холста, — не мельче масштаба на экране */
const BITMAP_STEPS: readonly number[] = [0.05, 0.1, 0.15, 0.25, 0.35, 0.5, 0.75, 1];

/** Колесо отчитывается в пикселях, строках или страницах — приводим к пикселям. */
function wheelDeltaPixels(deltaY: number, deltaMode: number): number {
  if (deltaMode === 1) return (deltaY * WHEEL_NOTCH_PIXELS) / WHEEL_NOTCH_LINES;
  if (deltaMode === 2) return deltaY * WHEEL_NOTCH_PIXELS * WHEEL_NOTCH_LINES;
  return deltaY;
}

/** Сдвиг колеса — целое деление колеса мыши, а не мелкое движение тачпада или щипок. */
export function isWheelNotch(deltaY: number, deltaMode = 0): boolean {
  return Math.abs(wheelDeltaPixels(deltaY, deltaMode)) >= WHEEL_NOTCH_DELTA;
}

/**
 * Во сколько раз изменить масштаб за одно событие колеса.
 * Мелкие сдвиги (щипок, тачпад) меняют масштаб пропорционально сдвигу — жест идёт за пальцем.
 * Деление колеса мыши — на ZOOM_WHEEL_STEP: иначе одно деление меняло масштаб сразу на 20%.
 */
export function wheelZoomFactor(deltaY: number, deltaMode = 0): number {
  const delta = Math.min(
    MAX_WHEEL_DELTA,
    Math.max(-MAX_WHEEL_DELTA, wheelDeltaPixels(deltaY, deltaMode))
  );
  if (!isWheelNotch(delta)) return Math.exp(-delta * WHEEL_FINE_SENSITIVITY);
  const notches = Math.max(1, Math.abs(delta) / WHEEL_NOTCH_PIXELS);
  return Math.pow(delta < 0 ? ZOOM_WHEEL_STEP : 1 / ZOOM_WHEEL_STEP, notches);
}

/** Держит масштаб в разумных пределах и убирает погрешность накопленных умножений. */
export function clampZoom(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Number(value.toFixed(3))));
}

export function stepZoom(current: number, factor: number): number {
  return clampZoom(current * factor);
}

/** Небольшой шаг меняется плавно, крупный — сразу. */
export function isGlideStep(factor: number): boolean {
  return factor <= ZOOM_GLIDE_MAX_FACTOR && factor >= 1 / ZOOM_GLIDE_MAX_FACTOR;
}

/**
 * Масштаб на пути от одного значения к другому (progress — доля пути по времени, 0…1).
 * Идём по логарифму: приближение равномерно при любом масштабе, к концу — с торможением.
 */
export function glideZoom(from: number, target: number, progress: number): number {
  const time = Math.min(1, Math.max(0, progress));
  const eased = 1 - (1 - time) ** 3;
  return clampZoom(from * (target / from) ** eased);
}

export function zoomPercent(zoom: number): number {
  return Math.round(zoom * 100);
}

/** Значение списка масштаба: готовый процент либо «custom» для произвольного. */
export function zoomSelectValue(zoom: number): string {
  const preset = ZOOM_PRESETS.find((item) => Math.abs(item - zoom) < 0.001);
  return preset ? String(preset) : CUSTOM_VALUE;
}

export function isCustomZoomValue(value: string): boolean {
  return value === CUSTOM_VALUE;
}

/** Проценты из поля точного масштаба: целые или дробные, с точкой или запятой. null — не число. */
export function parseZoomPercent(text: string): number | null {
  const trimmed = text.trim().replace(/%$/, '').trim();
  const value = Number(trimmed.replace(',', '.'));
  if (trimmed === '' || !Number.isFinite(value) || value <= 0) return null;
  return value;
}

/**
 * В каком разрешении рисовать картинку холста. Рисуем не мельче масштаба на экране,
 * но только ступенями: иначе каждое движение колеса перерисовывало бы весь макет.
 */
export function bitmapScaleFor(displayScale: number, devicePixelRatio: number): number {
  const wanted = displayScale * devicePixelRatio;
  return BITMAP_STEPS.find((step) => step >= wanted) ?? 1;
}
