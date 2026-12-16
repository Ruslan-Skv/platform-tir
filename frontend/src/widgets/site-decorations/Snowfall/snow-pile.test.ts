/**
 * Снежный покров: уровень никогда не превышает десятую часть экрана, а верх дюн — рельефный,
 * а не прямая линия.
 */
import {
  PILE_BUMP_SHARE,
  PILE_MAX_RATIO,
  duneShareAt,
  nextBumpHeight,
  nextSnowLevel,
  resolveMaxPile,
} from './snow-pile';

/** Ширина колонки сугробов — как в Snowfall. */
const COLUMN_WIDTH = 4;

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
];

/** Наборы фаз волн дюн: рельеф должен держаться при любом их сочетании. */
const PHASE_SETS = [
  [0, 0, 0],
  [1.3, 4.1, 2.2],
  [3.7, 0.4, 5.9],
  [5.1, 2.8, 0.7],
  [2.4, 5.6, 3.3],
];

/** Высота снега по колонкам, как его рисует Snowfall. `bumpShare` — насколько заполнены бугорки. */
function pileProfile(
  width: number,
  height: number,
  level: number,
  time: number,
  phases: number[],
  bumpShare = 0
): number[] {
  const maxPile = resolveMaxPile(height);
  const columns = Math.ceil(width / COLUMN_WIDTH);
  return Array.from({ length: columns }, (_, column) => {
    const dune =
      maxPile *
      (1 - PILE_BUMP_SHARE) *
      level *
      duneShareAt((column + 0.5) * COLUMN_WIDTH, width, time, phases);
    return dune + maxPile * PILE_BUMP_SHARE * bumpShare;
  });
}

describe('максимальная высота снега', () => {
  it('десятая часть экрана', () => {
    expect(resolveMaxPile(720)).toBe(72);
    expect(resolveMaxPile(1080)).toBe(108);
    expect(resolveMaxPile(2000)).toBe(200);
  });

  it('на очень низком экране — не меньше 24px, чтобы снег был виден', () => {
    expect(resolveMaxPile(200)).toBe(24);
    expect(resolveMaxPile(0)).toBe(24);
  });

  it('выше десятой части экрана снег не поднимается ни в одной точке', () => {
    for (const { width, height } of VIEWPORTS) {
      const maxPile = resolveMaxPile(height);
      for (const phases of PHASE_SETS) {
        for (const time of [0, 37, 245, 3600]) {
          // полностью выпавший снег: уровень и бугорки заполнены
          const profile = pileProfile(width, height, 1, time, phases, 1);
          expect(Math.max(...profile)).toBeLessThanOrEqual(maxPile);
        }
      }
      if (height * PILE_MAX_RATIO >= 24) {
        expect(maxPile / height).toBeLessThanOrEqual(PILE_MAX_RATIO);
      }
    }
  });
});

describe('уровень снега', () => {
  it('растёт со временем и не превышает 1', () => {
    const levelAfter = (seconds: number) => {
      let level = 0;
      for (let t = 0; t < seconds; t += 0.05) level = nextSnowLevel(level, 0.05);
      return level;
    };

    expect(levelAfter(60)).toBeGreaterThan(0.15);
    expect(levelAfter(540)).toBeGreaterThan(0.85);
    // за час непрерывного снегопада уровень остаётся в пределах единицы
    expect(levelAfter(3600)).toBeLessThanOrEqual(1);
    expect(levelAfter(3600)).toBeGreaterThan(levelAfter(540));
  });
});

describe('рельеф дюн', () => {
  it('ложбины не ниже доли вершины, вершины не выше единицы', () => {
    for (const { width } of VIEWPORTS) {
      for (const phases of PHASE_SETS) {
        for (let x = 0; x <= width; x += 7) {
          const share = duneShareAt(x, width, 12, phases);
          expect(share).toBeGreaterThanOrEqual(0.55 - 1e-9);
          expect(share).toBeLessThanOrEqual(1 + 1e-9);
        }
      }
    }
  });

  it('верх снега — дюны, а не прямая линия: перепад не меньше четверти максимальной высоты', () => {
    for (const { width, height } of VIEWPORTS) {
      const maxPile = resolveMaxPile(height);
      for (const phases of PHASE_SETS) {
        for (const time of [0, 37, 245]) {
          const profile = pileProfile(width, height, 1, time, phases);
          const relief = Math.max(...profile) - Math.min(...profile);
          expect(relief).toBeGreaterThanOrEqual(maxPile * 0.25);
        }
      }
    }
  });
});

describe('бугорки от приземления', () => {
  it('не выходят за свою долю высоты', () => {
    expect(nextBumpHeight(0, 4, 8)).toBe(4);
    // у самого предела добавка почти не меняет высоту
    expect(nextBumpHeight(7, 4, 8)).toBe(7.5);
    expect(nextBumpHeight(8, 4, 8)).toBe(8);
    // добавка больше самой доли — бугорок останавливается на пределе
    expect(nextBumpHeight(0, 4, 2)).toBe(2);
  });

  it('у предела растут медленнее, чем с нуля', () => {
    const fromZero = nextBumpHeight(0, 2, 8) - 0;
    const nearLimit = nextBumpHeight(6, 2, 8) - 6;

    expect(nearLimit).toBeLessThan(fromZero);
    expect(nearLimit).toBeGreaterThan(0);
  });
});
