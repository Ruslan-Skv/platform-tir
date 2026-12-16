/**
 * Снежный покров внизу экрана: уровень снега, рельеф дюн и бугорки от приземления снежинок.
 * Чистые формулы без canvas — по ним проверяются пределы высоты и форма рельефа.
 */

/** Максимальная высота снежного покрова — доля высоты экрана. */
export const PILE_MAX_RATIO = 0.1;
/** Минимальная максимальная высота покрова, px: десятая часть очень низкого экрана неразличима. */
const MIN_MAX_PILE = 24;
/** Скорость роста уровня снега, 1/сек: рост замедляется по мере заполнения. */
const PILE_FILL_PER_SECOND = 0.004;
/** Доля максимальной высоты покрова, которую занимают бугорки от приземления снежинок. */
export const PILE_BUMP_SHARE = 0.12;
/** Высота самой глубокой ложбины дюн — доля высоты вершины. */
const DUNE_MIN_SHARE = 0.55;

/** Волны рельефа дюн: длина — доля ширины экрана, амплитуда — относительная, дрейф — рад/сек. */
export const DUNE_WAVES = [
  { length: 0.82, amplitude: 1, speed: 0.021 },
  { length: 0.34, amplitude: 0.5, speed: -0.017 },
  { length: 0.14, amplitude: 0.22, speed: 0.027 },
] as const;

/** Максимальная высота покрова, px: десятая часть экрана, но не меньше MIN_MAX_PILE. */
export function resolveMaxPile(viewportHeight: number): number {
  return Math.max(MIN_MAX_PILE, Math.floor(viewportHeight * PILE_MAX_RATIO));
}

/** Новый уровень снега через dt секунд: растёт с насыщением и не превышает 1. */
export function nextSnowLevel(level: number, dt: number): number {
  return Math.min(1, level + PILE_FILL_PER_SECOND * dt * (1 - level));
}

/** Доля высоты дюн в точке x: 1 — вершина, DUNE_MIN_SHARE — самая глубокая ложбина. */
export function duneShareAt(
  x: number,
  width: number,
  time: number,
  phases: readonly number[]
): number {
  let wave = 0;
  let amplitudeSum = 0;
  DUNE_WAVES.forEach(({ length, amplitude, speed }, index) => {
    wave +=
      amplitude *
      Math.sin((x / (length * width)) * Math.PI * 2 + (phases[index] ?? 0) + speed * time);
    amplitudeSum += amplitude;
  });
  return DUNE_MIN_SHARE + (1 - DUNE_MIN_SHARE) * (0.5 + (0.5 * wave) / amplitudeSum);
}

/**
 * Новая высота бугорка после добавления addition px: чем бугорок ближе к своей доле высоты
 * (bumpMax), тем меньше добавка — рост останавливается плавно, без плоского среза.
 */
export function nextBumpHeight(bump: number, addition: number, bumpMax: number): number {
  return Math.min(bumpMax, bump + addition * Math.max(0, 1 - bump / bumpMax));
}
