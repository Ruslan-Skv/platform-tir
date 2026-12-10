/**
 * Движок анимации домика логотипа (компонент LogoHouseSphere): при наведении цветные
 * квадраты расщепляются на точки, которые собираются во вращающуюся сферу; когда курсор
 * уходит — сфера плавно тормозит, и точки возвращаются в квадраты. Та же сфера регулярно
 * показывается без наведения — по расписанию страницы (nextHouseSphereShow).
 *
 * Модуль без DOM: координаты — в единицах viewBox логотипа, время — в секундах.
 */

/** Контур домика: внешняя и внутренняя обводки в одном path (заливка кольца). */
export const HOUSE_PATH =
  'M194.48 88.67 111.63 5.82C108.46 2.6 104.24.86 99.71.86S90.97 2.6 87.79 5.82L4.96 88.67C1.74 91.84 0 96.06 0 100.59v120.33c0 9.26 7.57 16.87 16.87 16.87h165.69c9.31 0 16.87-7.61 16.87-16.87V100.59c0-4.52-1.74-8.74-4.96-11.92Zm-2 132.24c0 5.44-4.44 9.92-9.91 9.92H16.87c-5.48 0-9.91-4.48-9.91-9.92V100.58c0-2.61 1.04-5.17 2.87-7l82.88-82.84c3.74-3.78 10.26-3.74 14 0l82.84 82.84c1.91 1.87 2.91 4.35 2.91 7v120.33Z';

/** Внешний силуэт домика — первая (внешняя) обводка HOUSE_PATH, до первого `Z`. */
export const HOUSE_SILHOUETTE_PATH = HOUSE_PATH.slice(0, HOUSE_PATH.indexOf('Z') + 1);

export interface LogoSquare {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Радиус скругления углов. */
  radius: number;
}

const SQUARE_SHAPE = { width: 50.4, height: 49.13, radius: 12.18 } as const;

/** Цветные квадраты знака в порядке разметки логотипа: жёлтый, зелёный, синий, акцентный. */
export const LOGO_SQUARES: readonly LogoSquare[] = [
  { x: 44.58, y: 91.91, ...SQUARE_SHAPE },
  { x: 104.45, y: 91.91, ...SQUARE_SHAPE },
  { x: 44.58, y: 149.92, ...SQUARE_SHAPE },
  { x: 104.45, y: 149.92, ...SQUARE_SHAPE },
];

/** На сколько плиток по стороне делится каждый квадрат: 4×4 → 16 точек одного цвета. */
export const HOUSE_SPHERE_GRID = 4;

export const HOUSE_SPHERE_VIEW = {
  /** Центр сферы: вписана в домик и поднята над центром квадратов, чтобы отступы
   * от стен, крыши и пола вышли примерно одинаковыми. */
  centerX: 99.72,
  centerY: 141,
  radius: 72,
  /** Радиус точки в экваторе сферы (в единицах viewBox). */
  dotRadius: 8,
  /** Перспектива: ближние точки уходят дальше от центра, дальние прижимаются к нему. */
  perspective: 0.16,
  /** Наклон оси вращения — к зрителю и в плоскости экрана: точки идут по наклонным эллипсам. */
  tiltX: (18 * Math.PI) / 180,
  tiltZ: (-20 * Math.PI) / 180,
} as const;

export const HOUSE_SPHERE_TIMING = {
  /** Скорость сферы на полном ходу (рад/с) — оборот примерно за 3.7 с. */
  spinSpeed: 1.7,
  /** Постоянные времени разгона и торможения (с): останавливается заметно медленнее, чем разгоняется. */
  spinUp: 0.45,
  spinDown: 0.55,
  /** Квадрат трескается на плитки, прежде чем точки полетят, и закрывается, когда все они вернулись (с). */
  crackOpen: 0.16,
  crackClose: 0.1,
  /** Перелёт «квадрат → сфера» и обратно (с); часть точек стартует позже — вразнобой.
   * Обратно точки летят чуть быстрее: логотип не должен надолго «уезжать». */
  scatterDuration: 0.64,
  scatterStagger: 0.24,
  gatherDuration: 0.52,
  gatherStagger: 0.18,
  /** Самый короткий перелёт: точка, которой почти некуда лететь, не должна прыгать скачком. */
  minFlight: 0.16,
  /** Показы сферы без наведения: первый начинается через showDelay секунд после загрузки
      страницы, дальше — каждые showEvery, и каждый длится showDuration (с). */
  showDelay: 5,
  showEvery: 60,
  showDuration: 5,
} as const;

/** В какой части перелёта плитка превращается в точку (и точка — обратно в плитку). */
const SHAPE_WINDOW = {
  scatter: [0, 0.45] as const,
  gather: [0.55, 1] as const,
};

/** Плитка, на которую трескается квадрат: на столько меньше своей клетки и с такими углами. */
const CHIP_SHRINK = 0.18;
const CHIP_CORNER = 2.4;

/** Выгиб траектории: доля расстояния до цели, на которую точка отклоняется в середине пути. */
const FLIGHT_CURVE = 0.22;

/** Вид точки в зависимости от глубины: дальние мельче и бледнее. */
const DEPTH_SCALE = [0.68, 1.1] as const;
const DEPTH_OPACITY = [0.3, 1] as const;
/** Начиная с такой непрозрачительности точка считается ближней и рисуется поверх дальних. */
const FRONT_OPACITY = 0.8;

const clamp01 = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);

const smoothstep = (value: number) => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const moveToward = (value: number, target: number, maxStep: number) =>
  value < target ? Math.min(target, value + maxStep) : Math.max(target, value - maxStep);

/** Детерминированный генератор: раскладка точек одинакова при каждом рендере и в тестах. */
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

type Mat3 = readonly number[];

const rotationX = (angle: number): Mat3 => [
  1,
  0,
  0,
  0,
  Math.cos(angle),
  -Math.sin(angle),
  0,
  Math.sin(angle),
  Math.cos(angle),
];

const rotationY = (angle: number): Mat3 => [
  Math.cos(angle),
  0,
  Math.sin(angle),
  0,
  1,
  0,
  -Math.sin(angle),
  0,
  Math.cos(angle),
];

const rotationZ = (angle: number): Mat3 => [
  Math.cos(angle),
  -Math.sin(angle),
  0,
  Math.sin(angle),
  Math.cos(angle),
  0,
  0,
  0,
  1,
];

function multiply3x3(a: Mat3, b: Mat3): number[] {
  const product = new Array<number>(9);
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      product[row * 3 + col] =
        a[row * 3] * b[col] + a[row * 3 + 1] * b[3 + col] + a[row * 3 + 2] * b[6 + col];
    }
  }
  return product;
}

/** Наклон оси сферы — постоянная часть матрицы поворота. */
const SPHERE_TILT = multiply3x3(
  rotationZ(HOUSE_SPHERE_VIEW.tiltZ),
  rotationX(HOUSE_SPHERE_VIEW.tiltX)
);

/** Матрица поворота сферы для текущего угла: направление точки (в системе сферы) → экран. */
export function houseSphereFrame(spin: number): Mat3 {
  return multiply3x3(SPHERE_TILT, rotationY(spin));
}

/** Равномерная раскладка `count` направлений по сфере (спираль Фибоначчи), от полюса к полюсу. */
export function fibonacciSphere(count: number): { x: number; y: number; z: number }[] {
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  return Array.from({ length: count }, (_, index) => {
    const y = 1 - ((index + 0.5) * 2) / count;
    const ring = Math.sqrt(1 - y * y);
    const phi = index * goldenAngle;
    return { x: Math.cos(phi) * ring, y, z: Math.sin(phi) * ring };
  });
}

export interface HouseSphereParticle {
  /** Индекс квадрата, из которого вылетает точка (цвет точки = цвет квадрата). */
  squareIndex: number;
  /** Центр плитки в покое. */
  homeX: number;
  homeY: number;
  /** Размер клетки плитки в квадрате. */
  tileWidth: number;
  tileHeight: number;
  /** Радиусы углов клетки: [левый верхний, правый верхний, правый нижний, левый нижний]. */
  tileCorners: readonly [number, number, number, number];
  /** Направление точки на сфере — единичный вектор в системе сферы. */
  dirX: number;
  dirY: number;
  dirZ: number;
  /** В какую сторону и насколько выгибается траектория (−1…1). */
  curl: number;
}

/**
 * Раскладка точек: каждый квадрат делится на сетку плиток, вместе плитки квадрата
 * точно повторяют его форму (внешние углы скруглены как у квадрата). Точки идут
 * подряд по квадратам — на это опирается HouseSphereMotion.perSquare.
 *
 * Цвета на сфере перемешаны равномерно: точка `i` спирали принадлежит квадрату `i mod 4`,
 * а соседние по спирали точки далеко разнесены — каждый цвет образует свою «нить».
 */
export function buildHouseSphereParticles(grid = HOUSE_SPHERE_GRID): HouseSphereParticle[] {
  const squares = LOGO_SQUARES.length;
  const directions = fibonacciSphere(squares * grid * grid);
  const random = mulberry32(20261209);
  const particles: HouseSphereParticle[] = [];

  for (let squareIndex = 0; squareIndex < squares; squareIndex += 1) {
    const square = LOGO_SQUARES[squareIndex];
    const cellWidth = square.width / grid;
    const cellHeight = square.height / grid;
    // Скругление не должно быть больше самой плитки
    const corner = Math.min(square.radius, cellWidth, cellHeight);
    let directionIndex = squareIndex;

    for (let row = 0; row < grid; row += 1) {
      for (let col = 0; col < grid; col += 1) {
        const direction = directions[directionIndex];
        directionIndex += squares;
        particles.push({
          squareIndex,
          homeX: square.x + (col + 0.5) * cellWidth,
          homeY: square.y + (row + 0.5) * cellHeight,
          tileWidth: cellWidth,
          tileHeight: cellHeight,
          tileCorners: [
            row === 0 && col === 0 ? corner : 0,
            row === 0 && col === grid - 1 ? corner : 0,
            row === grid - 1 && col === grid - 1 ? corner : 0,
            row === grid - 1 && col === 0 ? corner : 0,
          ],
          dirX: direction.x,
          dirY: direction.y,
          dirZ: direction.z,
          curl: random() * 2 - 1,
        });
      }
    }
  }

  return particles;
}

/**
 * Path прямоугольника со своими радиусами у каждого угла (порядок как у tileCorners).
 * Радиусы пропорционально уменьшаются, если не помещаются на сторонах.
 */
export function roundedRectPath(
  x: number,
  y: number,
  width: number,
  height: number,
  topLeft: number,
  topRight: number,
  bottomRight: number,
  bottomLeft: number
): string {
  const sum = (a: number, b: number) => a + b || 1;
  const fit = Math.min(
    1,
    width / sum(topLeft, topRight),
    width / sum(bottomLeft, bottomRight),
    height / sum(topLeft, bottomLeft),
    height / sum(topRight, bottomRight)
  );
  const tl = topLeft * fit;
  const tr = topRight * fit;
  const br = bottomRight * fit;
  const bl = bottomLeft * fit;

  const n = (value: number) => value.toFixed(2);
  // Прямой угол обходится без команды: следующая за ним H/V сама приходит в вершину
  const corner = (radius: number, endX: number, endY: number) =>
    radius < 0.01 ? '' : `A${n(radius)} ${n(radius)} 0 0 1 ${n(endX)} ${n(endY)}`;

  const right = x + width;
  const bottom = y + height;
  return (
    `M${n(x + tl)} ${n(y)}` +
    `H${n(right - tr)}` +
    corner(tr, right, y + tr) +
    `V${n(bottom - br)}` +
    corner(br, right - br, bottom) +
    `H${n(x + bl)}` +
    corner(bl, x, bottom - bl) +
    `V${n(y + tl)}` +
    corner(tl, x + tl, y) +
    'Z'
  );
}

interface ParticleMotion {
  /** Положение: 0 — плитка на своём месте в квадрате, 1 — точка на сфере. */
  travel: number;
  fromTravel: number;
  /** Форма: 0 — плитка, 1 — круглая точка. */
  shape: number;
  fromShape: number;
  /** К чему идёт точка: 1 — сфера, 0 — квадрат. */
  target: number;
  startAt: number;
  delay: number;
  duration: number;
  scatterDelay: number;
  gatherDelay: number;
}

export interface HouseSquareMotion {
  /** 0 — квадрат целый (закрыт своей заливкой), 1 — рассыпался на отдельные плитки. */
  crack: number;
}

export interface HouseSphereMotion {
  particles: ParticleMotion[];
  /** По одному состоянию на квадрат LOGO_SQUARES. */
  squares: HouseSquareMotion[];
  /** Частицы идут подряд по квадратам: `squareIndex = floor(index / perSquare)`. */
  perSquare: number;
  /** Накопленный угол поворота сферы (рад). */
  spin: number;
  /** Текущая угловая скорость (рад/с). */
  speed: number;
  /** Курсор на домике. */
  hovering: boolean;
  /** Момент (с), до которого сферу держит показ по расписанию — без наведения. */
  showUntil: number;
  /** Сфера включена — наведением или показом по расписанию: точки летят на неё, она вращается. */
  active: boolean;
}

export function createHouseSphereMotion(
  particleCount: number,
  squareCount: number
): HouseSphereMotion {
  const random = mulberry32(601270);
  return {
    particles: Array.from({ length: particleCount }, () => ({
      travel: 0,
      fromTravel: 0,
      shape: 0,
      fromShape: 0,
      target: 0,
      startAt: 0,
      delay: 0,
      duration: 1,
      scatterDelay: random(),
      gatherDelay: random(),
    })),
    squares: Array.from({ length: squareCount }, () => ({ crack: 0 })),
    perSquare: particleCount / squareCount,
    spin: 0,
    speed: 0,
    hovering: false,
    showUntil: 0,
    active: false,
  };
}

/**
 * Смена цели: точки продолжают движение с текущих позиций (без скачка), каждая со своим
 * опозданием и длительностью — чем короче оставшийся путь, тем короче перелёт.
 */
function setSphereActive(motion: HouseSphereMotion, active: boolean, now: number) {
  if (motion.active === active) return;
  motion.active = active;
  const { crackOpen, scatterDuration, scatterStagger, gatherDuration, gatherStagger, minFlight } =
    HOUSE_SPHERE_TIMING;

  for (const state of motion.particles) {
    const distance = Math.abs(active ? 1 - state.travel : state.travel);
    state.fromTravel = state.travel;
    state.fromShape = state.shape;
    state.target = active ? 1 : 0;
    state.startAt = now;
    // На сфере квадрат сначала должен треснуть — отлёт ждёт этого
    state.delay =
      distance *
      (active
        ? crackOpen + state.scatterDelay * scatterStagger
        : state.gatherDelay * gatherStagger);
    state.duration = Math.max(
      minFlight,
      (active ? scatterDuration : gatherDuration) * (0.35 + 0.65 * distance)
    );
  }
}

/** Сфера включена, пока курсор на домике или не закончился показ по расписанию. */
function syncSphereActive(motion: HouseSphereMotion, now: number) {
  setSphereActive(motion, motion.hovering || now < motion.showUntil, now);
}

/** Курсор появился на домике или ушёл с него. */
export function setHouseSphereHover(motion: HouseSphereMotion, hovering: boolean, now: number) {
  motion.hovering = hovering;
  syncSphereActive(motion, now);
}

/** Показ сферы без наведения: [from, until) — секунды от начала отсчёта расписания. */
export interface HouseSphereShow {
  from: number;
  until: number;
}

/**
 * Расписание показов сферы без наведения: окно, в которое попадает `elapsed` (секунды от
 * начала отсчёта), — иначе ближайшее будущее. Первый показ начинается через showDelay,
 * дальше показы идут каждые showEvery и длятся showDuration.
 */
export function nextHouseSphereShow(elapsed: number): HouseSphereShow {
  const { showDelay, showEvery, showDuration } = HOUSE_SPHERE_TIMING;
  let index = Math.floor((elapsed - showDelay) / showEvery);
  // Этот показ уже закончился (или ещё не начинался) — берём следующий
  if (index < 0 || elapsed >= showDelay + index * showEvery + showDuration) index += 1;
  const from = showDelay + index * showEvery;
  return { from, until: from + showDuration };
}

/**
 * Показ сферы по расписанию: сфера держится без наведения до момента `until` (с), затем
 * складывается. Наведение во время показа работает как обычно.
 */
export function setHouseSphereShow(motion: HouseSphereMotion, until: number, now: number) {
  motion.showUntil = until;
  syncSphereActive(motion, now);
}

/** Все точки квадрата встали на свои места в плитках. */
function isSquareHome(motion: HouseSphereMotion, squareIndex: number): boolean {
  const start = squareIndex * motion.perSquare;
  for (let index = start; index < start + motion.perSquare; index += 1) {
    const state = motion.particles[index];
    if (state.target !== 0 || state.travel !== 0 || state.shape !== 0) return false;
  }
  return true;
}

const areSquaresSealed = (motion: HouseSphereMotion) =>
  motion.squares.every((square) => square.crack === 0);

/** Квадрат снова целый и закрыт своей заливкой — его плитки можно не рисовать. */
export const isHouseSquareSealed = (motion: HouseSphereMotion, squareIndex: number) =>
  !motion.active && motion.squares[squareIndex].crack === 0;

export function advanceHouseSphere(motion: HouseSphereMotion, now: number, dt: number) {
  // Показ по расписанию закончился, а курсора на домике нет — точки возвращаются
  syncSphereActive(motion, now);

  const { spinSpeed, spinUp, spinDown, crackOpen, crackClose } = HOUSE_SPHERE_TIMING;
  const targetSpeed = motion.active ? spinSpeed : 0;
  motion.speed +=
    (targetSpeed - motion.speed) * (1 - Math.exp(-dt / (motion.active ? spinUp : spinDown)));
  motion.spin += motion.speed * dt;

  for (const state of motion.particles) {
    const time = clamp01((now - state.startAt - state.delay) / state.duration);
    const [from, to] = motion.active ? SHAPE_WINDOW.scatter : SHAPE_WINDOW.gather;
    state.travel = state.fromTravel + (state.target - state.fromTravel) * easeInOutCubic(time);
    state.shape =
      state.fromShape + (state.target - state.fromShape) * smoothstep((time - from) / (to - from));
  }

  // Квадрат держится треснувшим, пока не вернутся все его точки, — тогда закрывается
  motion.squares.forEach((square, index) => {
    const closing = !motion.active && isSquareHome(motion, index);
    square.crack = moveToward(
      square.crack,
      closing ? 0 : 1,
      dt / (closing ? crackClose : crackOpen)
    );
  });

  // Экспонента не доходит до нуля: обнуляем, когда вращение уже не заметно или все квадраты целые
  if (!motion.active && (motion.speed < 0.02 || areSquaresSealed(motion))) motion.speed = 0;
}

/** Логотип в исходном виде: квадраты целые и сфера остановилась. */
export function isHouseSphereAtRest(motion: HouseSphereMotion): boolean {
  return !motion.active && motion.speed === 0 && areSquaresSealed(motion);
}

export interface HouseSphereSample {
  /** Атрибут `d` элемента <path>. */
  path: string;
  opacity: number;
  /** Ближняя точка — рисуется поверх дальних. */
  front: boolean;
}

/**
 * Положение и вид точки в текущем кадре. `crack` — состояние её квадрата
 * (HouseSquareMotion.crack).
 */
export function sampleHouseSphere(
  particle: HouseSphereParticle,
  state: ParticleMotion,
  crack: number,
  frame: Mat3,
  sample: HouseSphereSample
): void {
  const { centerX, centerY, radius, dotRadius, perspective } = HOUSE_SPHERE_VIEW;
  const { dirX, dirY, dirZ } = particle;

  // Точка на сфере: ось вращения наклонена; y в SVG направлен вниз, поэтому знак меняется
  const x = frame[0] * dirX + frame[1] * dirY + frame[2] * dirZ;
  const y = frame[3] * dirX + frame[4] * dirY + frame[5] * dirZ;
  const z = frame[6] * dirX + frame[7] * dirY + frame[8] * dirZ;
  const depth = (z + 1) / 2;
  const scale = 1 / (1 - z * perspective);
  const targetX = centerX + x * radius * scale;
  const targetY = centerY - y * radius * scale;

  const travel = state.travel;
  const offsetX = targetX - particle.homeX;
  const offsetY = targetY - particle.homeY;
  let positionX = particle.homeX + offsetX * travel;
  let positionY = particle.homeY + offsetY * travel;

  // Траектория — дуга: отклонение перпендикулярно прямой «откуда → куда», ноль на концах
  if (travel > 0 && travel < 1) {
    const bend = Math.sin(Math.PI * travel) * particle.curl * FLIGHT_CURVE;
    positionX -= offsetY * bend;
    positionY += offsetX * bend;
  }

  // Ближние точки крупнее и ярче — так сфера читается объёмом
  const dotR = dotRadius * (DEPTH_SCALE[0] + (DEPTH_SCALE[1] - DEPTH_SCALE[0]) * depth);

  // Форма: точная клетка → плитка с зазором (квадрат треснул) → круглая точка
  const open = smoothstep(crack);
  const shape = state.shape;
  const chipWidth = particle.tileWidth * (1 - CHIP_SHRINK);
  const chipHeight = particle.tileHeight * (1 - CHIP_SHRINK);
  const tileWidth = particle.tileWidth + (chipWidth - particle.tileWidth) * open;
  const tileHeight = particle.tileHeight + (chipHeight - particle.tileHeight) * open;
  const width = tileWidth + (dotR * 2 - tileWidth) * shape;
  const height = tileHeight + (dotR * 2 - tileHeight) * shape;
  const [tl, tr, br, bl] = particle.tileCorners;
  // Угол клетки → угол плитки (скругляется, когда квадрат треснул) → радиус точки
  const corner = (atRest: number) => {
    const tileCorner = atRest + (CHIP_CORNER - atRest) * open;
    return tileCorner + (dotR - tileCorner) * shape;
  };

  sample.path = roundedRectPath(
    positionX - width / 2,
    positionY - height / 2,
    width,
    height,
    corner(tl),
    corner(tr),
    corner(br),
    corner(bl)
  );
  const depthOpacity =
    DEPTH_OPACITY[0] + (DEPTH_OPACITY[1] - DEPTH_OPACITY[0]) * smoothstep(depth / 0.62);
  sample.opacity = 1 + (depthOpacity - 1) * travel;
  sample.front = sample.opacity >= FRONT_OPACITY;
}
