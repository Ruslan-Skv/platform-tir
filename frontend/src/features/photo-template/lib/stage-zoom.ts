/** Масштаб холста: «вписать» целиком либо доля от натуральной величины (1 — 100%) */
export type StageZoom = 'fit' | number;

/** Масштаб, меньше которого холст уже не рассмотреть */
export const ZOOM_MIN = 0.05;
export const ZOOM_MAX = 8;
/** Готовые значения в списке масштаба */
export const ZOOM_PRESETS: readonly number[] = [0.25, 0.5, 0.75, 1, 1.5, 2, 4];
/** Во столько раз меняется масштаб за одно нажатие Ctrl + «+» / «−» */
export const ZOOM_KEY_STEP = 1.25;

const CUSTOM_VALUE = 'custom';
/** Колесо со свободным ходом не должно прыгать по масштабу скачками */
const MAX_WHEEL_DELTA = 400;
/** Ступени, в которых рисуется картинка холста, — не мельче масштаба на экране */
const BITMAP_STEPS: readonly number[] = [0.05, 0.1, 0.15, 0.25, 0.35, 0.5, 0.75, 1];

/** Во сколько раз изменить масштаб за один жест колеса: плавно, как в графических редакторах. */
export function wheelZoomFactor(deltaY: number): number {
  const delta = Math.min(MAX_WHEEL_DELTA, Math.max(-MAX_WHEEL_DELTA, deltaY));
  return Math.exp(-delta * 0.002);
}

/** Держит масштаб в разумных пределах и убирает погрешность накопленных умножений. */
export function clampZoom(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Number(value.toFixed(3))));
}

export function stepZoom(current: number, factor: number): number {
  return clampZoom(current * factor);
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

/**
 * В каком разрешении рисовать картинку холста. Рисуем не мельче масштаба на экране,
 * но только ступенями: иначе каждое движение колеса перерисовывало бы весь макет.
 */
export function bitmapScaleFor(displayScale: number, devicePixelRatio: number): number {
  const wanted = displayScale * devicePixelRatio;
  return BITMAP_STEPS.find((step) => step >= wanted) ?? 1;
}
