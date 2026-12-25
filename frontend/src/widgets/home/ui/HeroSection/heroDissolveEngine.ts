/**
 * Движок перехода «распад на пиксели» для слайд-шоу Hero (HeroDissolveSlideshow): текущее фото
 * спокойно рассыпается на мелкие квадратики — они чуть смещаются в стороны и мельчают, общего
 * движения к краям нет, — и плавно собираются на свои места уже цветами следующего фото. Как у
 * квадратиков логотипа (houseSphereEngine), каждый квадратик живёт со своим опозданием.
 * Квадратик не выходит за края фото, в котором он есть.
 *
 * Модуль без DOM: координаты — CSS-пиксели рамки слайд-шоу (её верхний левый угол — 0, 0),
 * время — в секундах от начала перехода.
 */

export const HERO_DISSOLVE = {
  /** Сколько фото стоит в покое после перехода — до начала следующего (с). */
  calmSeconds: 6,
  /** Фото занимает в рамке ту же долю, что слайд карусели. */
  frame: { widthRatio: 0.75, heightRatio: 1 },
  /** Квадратик, на которые распадается фото: сторона фото делится на клетки примерно по targetPx (CSS px). */
  chip: { targetPx: 2.8, min: 24, max: 200 },
  timing: {
    /** Фото трескается на квадратики: открываются зазоры (с). Квадратики смещаются, когда трещина открылась. */
    crack: 0.28,
    /** Распад: разброс стартов и длительность смещения (с). */
    leaveStagger: 0.35,
    leaveJitter: 0.1,
    burst: 0.6,
    burstJitter: 0.1,
    /** Сборка: квадратики возвращаются на свои места. */
    arriveStagger: 0.15,
    gather: 0.8,
    gatherJitter: 0.1,
    /** Квадратик сел на место: зазор закрывается (с). */
    close: 0.2,
    /** Хрустящее фото нового слайда проявляется, не дожидаясь последних квадратиков (с до посадки). */
    revealLead: 0.4,
  },
  shape: {
    /** Доля волны «от центра к краям» в порядке распада: 0 — вразнобой, 1 — строгая волна. */
    wave: 0.3,
    /** Треснувший квадратик: на столько меньше клетки. */
    crackShrink: 0.3,
    /** В рассыпанном состоянии квадратик мельче клетки — доля, у каждого своя. */
    flightMin: 0.5,
    flightMax: 0.7,
    /** Смещение в сторону — не дальше этого числа клеток, самое короткое — доля от него. Направление случайное. */
    driftCells: 2.5,
    minDrift: 0.4,
  },
} as const;

export interface DissolveRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const clamp = (value: number, min: number, max: number) =>
  value < min ? min : value > max ? max : value;

const clamp01 = (value: number) => clamp(value, 0, 1);

const smoothstep = (value: number) => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const lerp = (from: number, to: number, k: number) => from + (to - from) * k;

/** Детерминированный генератор: распад одинаков при каждом переходе и в тестах. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Рамка фото внутри квадратной рамки слайд-шоу со стороной `box` — как слайд карусели. */
export function dissolveFrameRect(box: number): DissolveRect {
  const width = box * HERO_DISSOLVE.frame.widthRatio;
  const height = box * HERO_DISSOLVE.frame.heightRatio;
  return { left: (box - width) / 2, top: (box - height) / 2, width, height };
}

/** Прямоугольник картинки, вписанной в рамку (contain) и центрированной — как background-size: contain. */
export function containRect(
  image: { width: number; height: number },
  frame: DissolveRect
): DissolveRect {
  const scale = Math.min(frame.width / image.width, frame.height / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  return {
    left: frame.left + (frame.width - width) / 2,
    top: frame.top + (frame.height - height) / 2,
    width,
    height,
  };
}

export interface DissolveGrid {
  /** Прямоугольник, который занимают оба фото. */
  left: number;
  top: number;
  width: number;
  height: number;
  cols: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
}

/** Сетка квадратных клеток по прямоугольнику, покрывающему все фото перехода. */
export function buildDissolveGrid(rects: readonly DissolveRect[]): DissolveGrid {
  const left = Math.min(...rects.map((rect) => rect.left));
  const top = Math.min(...rects.map((rect) => rect.top));
  const right = Math.max(...rects.map((rect) => rect.left + rect.width));
  const bottom = Math.max(...rects.map((rect) => rect.top + rect.height));
  const width = right - left;
  const height = bottom - top;
  const { targetPx, min, max } = HERO_DISSOLVE.chip;
  const cols = clamp(Math.round(width / targetPx), min, max);
  const cellWidth = width / cols;
  const rows = Math.max(1, Math.round(height / cellWidth));
  return {
    left,
    top,
    width,
    height,
    cols,
    rows,
    cellWidth,
    cellHeight: height / rows,
  };
}

/** Фото перехода: где стоит и средний цвет каждой клетки сетки (RGBA, cols × rows × 4; alpha = 0 — клетки нет). */
export interface DissolvePhoto {
  rect: DissolveRect;
  colors: Uint8ClampedArray;
}

/** Границы, внутри которых остаётся центр квадратика. */
export interface DissolveBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface DissolveParticle {
  /** Центр клетки: здесь квадратик стоит в исходном фото и сюда же возвращается в новом. */
  x: number;
  y: number;
  cellWidth: number;
  cellHeight: number;
  /** Клетка есть в исходном фото и в новом. */
  hasFrom: boolean;
  hasTo: boolean;
  fromRed: number;
  fromGreen: number;
  fromBlue: number;
  toRed: number;
  toGreen: number;
  toBlue: number;
  /** Точка, куда квадратик смещается, пока фото рассыпано, и его сторона там — доля клетки. */
  scatterX: number;
  scatterY: number;
  flightSize: number;
  /** Момент, когда квадратик становится цветом нового фото (с). */
  swapAt: number;
  /** Границы, внутри которых остаётся центр этого квадратика. */
  bounds: DissolveBounds;
  /** Моменты (с): смещение, начало возврата, посадка; длительности ног пути. */
  leaveAt: number;
  burstDuration: number;
  arriveAt: number;
  gatherDuration: number;
  landAt: number;
}

export interface DissolvePlan {
  particles: DissolveParticle[];
  /** Прямоугольник, который занимают оба фото: за его края не выходит ни один квадратик. */
  rect: DissolveRect;
  /** Хрустящее фото нового слайда проявляется, не дожидаясь последних квадратиков (с). */
  revealAt: number;
  /** Все квадратики на местах, зазоры закрыты (с). */
  doneAt: number;
}

/**
 * План перехода: по квадратику на клетку сетки. Клетка, занятая только новым фото, — квадратик,
 * который проявляется в рассыпанной массе и садится на место; занятая только исходным — тает.
 */
export function buildDissolvePlan(
  from: DissolvePhoto,
  to: DissolvePhoto,
  grid: DissolveGrid
): DissolvePlan {
  const { shape, timing } = HERO_DISSOLVE;
  const random = mulberry32(601270);
  const centerX = grid.left + grid.width / 2;
  const centerY = grid.top + grid.height / 2;
  const half = Math.max(grid.width, grid.height) / 2;
  const cell = Math.min(grid.cellWidth, grid.cellHeight);
  const inset = cell / 2;
  // Общая часть фото: внутри неё остаются квадратики, которые есть в обоих
  const sharedLeft = Math.max(from.rect.left, to.rect.left);
  const sharedTop = Math.max(from.rect.top, to.rect.top);
  const shared: DissolveRect = {
    left: sharedLeft,
    top: sharedTop,
    width: Math.min(from.rect.left + from.rect.width, to.rect.left + to.rect.width) - sharedLeft,
    height: Math.min(from.rect.top + from.rect.height, to.rect.top + to.rect.height) - sharedTop,
  };
  /** Границы квадратика: его фото с отступом в половину клетки — центр внутри, и квадратик целиком внутри фото. */
  const boundsOf = (rect: DissolveRect, x: number, y: number): DissolveBounds => ({
    // Крайняя клетка считается занятой, даже если её центр чуть за краем, — на месте квадратик не сдвигаем
    left: Math.min(rect.left + inset, x),
    top: Math.min(rect.top + inset, y),
    right: Math.max(rect.left + rect.width - inset, x),
    bottom: Math.max(rect.top + rect.height - inset, y),
  });
  // Край фото не пускает квадратик наружу: он столько же уходит в обратную сторону
  const bounce = (from: number, to: number, min: number, max: number) =>
    to < min || to > max ? clamp(2 * from - to, min, max) : to;
  const particles: DissolveParticle[] = [];
  let settleAt = 0;

  for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      const offset = (row * grid.cols + col) * 4;
      const hasFrom = from.colors[offset + 3] > 0;
      const hasTo = to.colors[offset + 3] > 0;
      if (!hasFrom && !hasTo) continue;

      const x = grid.left + (col + 0.5) * grid.cellWidth;
      const y = grid.top + (row + 0.5) * grid.cellHeight;
      // Квадратик не выходит за края фото, в котором он есть: в обоих — за их общую часть
      const bounds = boundsOf(hasFrom && hasTo ? shared : hasFrom ? from.rect : to.rect, x, y);

      // Порядок распада — почти вразнобой
      const edge = clamp01(Math.hypot(x - centerX, y - centerY) / half);
      const leaveOrder = clamp01(shape.wave * edge + (1 - shape.wave) * random());
      const leaveAt =
        timing.crack + leaveOrder * timing.leaveStagger + random() * timing.leaveJitter;
      const burstDuration = timing.burst * (1 + (random() - 0.5) * 2 * timing.burstJitter);
      const arriveAt = leaveAt + burstDuration;
      const gatherDuration = timing.gather * (1 + (random() - 0.5) * 2 * timing.gatherJitter);
      const landAt = arriveAt + random() * timing.arriveStagger + gatherDuration;
      settleAt = Math.max(settleAt, landAt);
      const swapAt = arriveAt + random() * gatherDuration;

      // Смещение короткое и в случайную сторону — к краям ничто не летит
      const angle = random() * Math.PI * 2;
      const reach = shape.driftCells * cell * lerp(shape.minDrift, 1, random());

      particles.push({
        x,
        y,
        cellWidth: grid.cellWidth,
        cellHeight: grid.cellHeight,
        hasFrom,
        hasTo,
        // Квадратика, которого в одном из фото не было, не бывает в другом цвете — он не меняет цвет
        fromRed: hasFrom ? from.colors[offset] : to.colors[offset],
        fromGreen: hasFrom ? from.colors[offset + 1] : to.colors[offset + 1],
        fromBlue: hasFrom ? from.colors[offset + 2] : to.colors[offset + 2],
        toRed: hasTo ? to.colors[offset] : from.colors[offset],
        toGreen: hasTo ? to.colors[offset + 1] : from.colors[offset + 1],
        toBlue: hasTo ? to.colors[offset + 2] : from.colors[offset + 2],
        scatterX: bounce(x, x + Math.cos(angle) * reach, bounds.left, bounds.right),
        scatterY: bounce(y, y + Math.sin(angle) * reach, bounds.top, bounds.bottom),
        flightSize: lerp(shape.flightMin, shape.flightMax, random()),
        swapAt,
        bounds,
        leaveAt,
        burstDuration,
        arriveAt,
        gatherDuration,
        landAt,
      });
    }
  }

  return {
    particles,
    rect: {
      left: grid.left,
      top: grid.top,
      width: grid.width,
      height: grid.height,
    },
    revealAt: settleAt - timing.revealLead,
    doneAt: settleAt + timing.close,
  };
}

/** Насколько открылась трещина (0…1): зазоры между квадратиками. */
export const dissolveCrack = (time: number) => smoothstep(time / HERO_DISSOLVE.timing.crack);

export interface DissolveChip {
  x: number;
  y: number;
  width: number;
  height: number;
  red: number;
  green: number;
  blue: number;
  /** Цвет: 0 — исходного фото, 1 — нового. */
  mix: number;
  alpha: number;
}

export const createDissolveChip = (): DissolveChip => ({
  x: 0,
  y: 0,
  width: 0,
  height: 0,
  red: 0,
  green: 0,
  blue: 0,
  mix: 0,
  alpha: 0,
});

/** Квадратик в момент `time`; `crack` — состояние трещины (dissolveCrack). */
export function sampleDissolve(
  plan: DissolvePlan,
  index: number,
  time: number,
  crack: number,
  out: DissolveChip
): void {
  const { shape, timing } = HERO_DISSOLVE;
  const particle = plan.particles[index];
  const cracked = 1 - shape.crackShrink;
  let x = particle.x;
  let y = particle.y;
  // Сторона — доля клетки; на месте квадратик только трескается
  let size = 1 - shape.crackShrink * crack;
  // Квадратик меняет цвет, когда возвращается на место
  const mix = time >= particle.swapAt ? 1 : 0;
  let alpha = particle.hasFrom ? 1 : 0;

  if (time >= particle.leaveAt && time < particle.arriveAt) {
    if (particle.hasFrom) {
      // Распад: квадратик смещается в сторону и мельчает — плавно, с разгоном и торможением
      const travel = easeInOutCubic(clamp01((time - particle.leaveAt) / particle.burstDuration));
      x = lerp(particle.x, particle.scatterX, travel);
      y = lerp(particle.y, particle.scatterY, travel);
      size = lerp(cracked, particle.flightSize, smoothstep(travel));
    } else {
      // В исходном фото этой клетки не было — квадратик проявится в рассыпанной массе
      alpha = 0;
    }
  } else if (time >= particle.arriveAt && time < particle.landAt) {
    const progress = clamp01((time - particle.arriveAt) / particle.gatherDuration);
    if (particle.hasTo) {
      // Сборка: на своё место в новом фото
      const travel = easeInOutCubic(progress);
      x = lerp(particle.scatterX, particle.x, travel);
      y = lerp(particle.scatterY, particle.y, travel);
      size = lerp(particle.flightSize, cracked, smoothstep(travel));
      if (!particle.hasFrom) alpha = smoothstep(progress / 0.35);
    } else {
      // В новом фото этой клетки нет — квадратик остаётся в стороне и тает
      x = particle.scatterX;
      y = particle.scatterY;
      size = particle.flightSize;
      alpha = 1 - smoothstep(progress / 0.6);
    }
  } else if (time >= particle.landAt && particle.hasTo) {
    // Сел на место: закрывает зазор. Проявившийся в массе квадратик к этому моменту уже полностью виден
    alpha = 1;
    size = lerp(cracked, 1, smoothstep((time - particle.landAt) / timing.close));
  } else if (time >= particle.landAt) {
    alpha = 0;
  }

  out.x = clamp(x, particle.bounds.left, particle.bounds.right);
  out.y = clamp(y, particle.bounds.top, particle.bounds.bottom);
  out.width = particle.cellWidth * size;
  out.height = particle.cellHeight * size;
  out.red = mix ? particle.toRed : particle.fromRed;
  out.green = mix ? particle.toGreen : particle.fromGreen;
  out.blue = mix ? particle.toBlue : particle.fromBlue;
  out.mix = mix;
  out.alpha = alpha;
}
