import {
  HOUSE_PATH,
  HOUSE_SILHOUETTE_PATH,
  HOUSE_SPHERE_GRID,
  HOUSE_SPHERE_TIMING,
  type HouseSphereSample,
  LOGO_SQUARES,
  advanceHouseSphere,
  buildHouseSphereParticles,
  createHouseSphereMotion,
  fibonacciSphere,
  houseSphereFrame,
  isHouseSphereAtRest,
  isHouseSquareSealed,
  nextHouseSphereShow,
  roundedRectPath,
  sampleHouseSphere,
  setHouseSphereHover,
  setHouseSphereShow,
} from './houseSphereEngine';

const FRAME = 1 / 60;

/** Прогон движка по кадрам: время идёт шагами по 1/60 с. */
function createSimulation() {
  const particles = buildHouseSphereParticles();
  const motion = createHouseSphereMotion(particles.length, LOGO_SQUARES.length);
  let now = 10;
  return {
    particles,
    motion,
    /** Текущее время прогона. */
    get now() {
      return now;
    },
    tick(seconds: number) {
      for (let frame = 0; frame < Math.round(seconds / FRAME); frame += 1) {
        now += FRAME;
        advanceHouseSphere(motion, now, FRAME);
      }
    },
    hover(hovering: boolean) {
      setHouseSphereHover(motion, hovering, now);
    },
    /** Показ сферы без наведения, который заканчивается в момент `until`. */
    show(until: number) {
      setHouseSphereShow(motion, until, now);
    },
  };
}

function sampleAll(
  particles: ReturnType<typeof buildHouseSphereParticles>,
  motion: ReturnType<typeof createHouseSphereMotion>
) {
  const frame = houseSphereFrame(motion.spin);
  return particles.map((particle, index) => {
    const sample: HouseSphereSample = { path: '', opacity: 1, front: true };
    sampleHouseSphere(
      particle,
      motion.particles[index],
      motion.squares[particle.squareIndex].crack,
      frame,
      sample
    );
    return sample;
  });
}

/** Точки path, который строит roundedRectPath (команды M/H/V/L/A/Z). */
function pathPoints(path: string): { x: number; y: number }[] {
  const points: { x: number; y: number }[] = [];
  let x = 0;
  let y = 0;
  for (const command of path.match(/[MHVLAZ][^MHVLAZ]*/g) ?? []) {
    const numbers = (command.slice(1).match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    if (command[0] === 'M' || command[0] === 'L') {
      [x, y] = numbers;
    } else if (command[0] === 'H') {
      x = numbers[0];
    } else if (command[0] === 'V') {
      y = numbers[0];
    } else if (command[0] === 'A') {
      [x, y] = numbers.slice(-2);
    }
    points.push({ x, y });
  }
  return points;
}

const bounds = (points: { x: number; y: number }[]) => ({
  left: Math.min(...points.map((point) => point.x)),
  right: Math.max(...points.map((point) => point.x)),
  top: Math.min(...points.map((point) => point.y)),
  bottom: Math.max(...points.map((point) => point.y)),
});

describe('HOUSE_SILHOUETTE_PATH', () => {
  it('это внешняя обводка домика — первая часть контура, замкнутая и без «дырки»', () => {
    expect(HOUSE_PATH.startsWith(HOUSE_SILHOUETTE_PATH)).toBe(true);
    expect(HOUSE_SILHOUETTE_PATH.startsWith('M')).toBe(true);
    expect(HOUSE_SILHOUETTE_PATH.endsWith('Z')).toBe(true);
    // Вторая обводка (внутренняя) начинается с относительного `m` — в силуэте её нет
    expect(HOUSE_SILHOUETTE_PATH).not.toMatch(/[Mm].*[Mm]/);
    expect(HOUSE_PATH.length).toBeGreaterThan(HOUSE_SILHOUETTE_PATH.length);
  });
});

describe('LOGO_SQUARES', () => {
  it('четыре одинаковых квадрата сеткой 2×2 — как в разметке логотипа', () => {
    expect(LOGO_SQUARES).toHaveLength(4);
    const [yellow, green, blue, red] = LOGO_SQUARES;
    expect(yellow).toEqual({ x: 44.58, y: 91.91, width: 50.4, height: 49.13, radius: 12.18 });
    expect(green.y).toBe(yellow.y);
    expect(blue.x).toBe(yellow.x);
    expect(red.x).toBe(green.x);
    expect(red.y).toBe(blue.y);
    // Второй столбец правнее первого, вторая строка ниже первой — с зазором
    expect(green.x).toBeGreaterThan(yellow.x + yellow.width);
    expect(blue.y).toBeGreaterThan(yellow.y + yellow.height);
    for (const square of LOGO_SQUARES) {
      expect(square.width).toBe(yellow.width);
      expect(square.height).toBe(yellow.height);
    }
  });
});

describe('fibonacciSphere', () => {
  it('направления единичные и все разные', () => {
    const directions = fibonacciSphere(64);
    for (const direction of directions) {
      expect(Math.hypot(direction.x, direction.y, direction.z)).toBeCloseTo(1, 12);
    }
    for (let i = 0; i < directions.length; i += 1) {
      for (let j = i + 1; j < directions.length; j += 1) {
        const a = directions[i];
        const b = directions[j];
        expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeGreaterThan(0.1);
      }
    }
  });
});

describe('buildHouseSphereParticles', () => {
  const particles = buildHouseSphereParticles();
  const perSquare = HOUSE_SPHERE_GRID ** 2;

  it('по сетке плиток на каждый квадрат, подряд по квадратам', () => {
    expect(particles).toHaveLength(LOGO_SQUARES.length * perSquare);
    particles.forEach((particle, index) => {
      expect(particle.squareIndex).toBe(Math.floor(index / perSquare));
    });
  });

  it('плитки точно складываются в квадрат: та же площадь и тот же охват', () => {
    LOGO_SQUARES.forEach((square, squareIndex) => {
      const tiles = particles.slice(squareIndex * perSquare, (squareIndex + 1) * perSquare);
      const area = tiles.reduce((sum, tile) => sum + tile.tileWidth * tile.tileHeight, 0);
      expect(area).toBeCloseTo(square.width * square.height, 6);
      const left = Math.min(...tiles.map((tile) => tile.homeX - tile.tileWidth / 2));
      const right = Math.max(...tiles.map((tile) => tile.homeX + tile.tileWidth / 2));
      const top = Math.min(...tiles.map((tile) => tile.homeY - tile.tileHeight / 2));
      const bottom = Math.max(...tiles.map((tile) => tile.homeY + tile.tileHeight / 2));
      expect(left).toBeCloseTo(square.x, 6);
      expect(right).toBeCloseTo(square.x + square.width, 6);
      expect(top).toBeCloseTo(square.y, 6);
      expect(bottom).toBeCloseTo(square.y + square.height, 6);
    });
  });

  it('скруглён только внешний угол угловых плиток — как у квадрата', () => {
    const radius = LOGO_SQUARES[0].radius;
    const cornersOf = (row: number, col: number) =>
      particles[row * HOUSE_SPHERE_GRID + col].tileCorners;
    expect(cornersOf(0, 0)).toEqual([radius, 0, 0, 0]);
    expect(cornersOf(0, 3)).toEqual([0, radius, 0, 0]);
    expect(cornersOf(3, 3)).toEqual([0, 0, radius, 0]);
    expect(cornersOf(3, 0)).toEqual([0, 0, 0, radius]);
    expect(cornersOf(1, 2)).toEqual([0, 0, 0, 0]);
    expect(cornersOf(2, 1)).toEqual([0, 0, 0, 0]);
  });

  it('у каждого квадрата свои направления на сфере, все точки разные', () => {
    const seen = new Set<string>();
    for (const particle of particles) {
      seen.add(
        [particle.dirX, particle.dirY, particle.dirZ].map((value) => value.toFixed(6)).join(',')
      );
      expect(Math.hypot(particle.dirX, particle.dirY, particle.dirZ)).toBeCloseTo(1, 12);
    }
    expect(seen.size).toBe(particles.length);
  });

  it('раскладка одинакова при каждом вызове', () => {
    expect(buildHouseSphereParticles()).toEqual(particles);
  });
});

describe('roundedRectPath', () => {
  it('без скруглений — прямоугольник из прямых отрезков', () => {
    expect(roundedRectPath(10, 20, 30, 40, 0, 0, 0, 0)).toBe(
      'M10.00 20.00H40.00V60.00H10.00V20.00Z'
    );
  });

  it('радиус в половину стороны — круг из четырёх дуг', () => {
    const circle = roundedRectPath(0, 0, 20, 20, 10, 10, 10, 10);
    expect(circle.match(/A/g)).toHaveLength(4);
    expect(bounds(pathPoints(circle))).toEqual({ left: 0, right: 20, top: 0, bottom: 20 });
    // Все точки лежат на одной окружности — ни одного «угла»
    for (const point of pathPoints(circle)) {
      expect(Math.hypot(point.x - 10, point.y - 10)).toBeCloseTo(10, 2);
    }
  });

  it('слишком большие радиусы пропорционально уменьшаются, чтобы поместились на сторонах', () => {
    const path = roundedRectPath(0, 0, 10, 4, 8, 8, 8, 8);
    expect(path.match(/A2\.00 2\.00/g)).toHaveLength(4);
    const box = bounds(pathPoints(path));
    expect(box.left).toBe(0);
    expect(box.right).toBe(10);
    expect(box.top).toBe(0);
    expect(box.bottom).toBe(4);
  });
});

describe('houseSphereFrame', () => {
  it('матрица поворота сохраняет длины и углы', () => {
    for (const spin of [0, 0.7, 2.4, 5.9]) {
      const m = houseSphereFrame(spin);
      for (let row = 0; row < 3; row += 1) {
        for (let col = 0; col < 3; col += 1) {
          const dot = [0, 1, 2].reduce((sum, k) => sum + m[row * 3 + k] * m[col * 3 + k], 0);
          expect(dot).toBeCloseTo(row === col ? 1 : 0, 10);
        }
      }
    }
  });
});

describe('анимация домика', () => {
  it('стартует из покоя: квадраты целые и закрыты', () => {
    const { motion } = createSimulation();
    expect(isHouseSphereAtRest(motion)).toBe(true);
    expect(motion.squares.every((square) => square.crack === 0)).toBe(true);
    LOGO_SQUARES.forEach((_, index) => expect(isHouseSquareSealed(motion, index)).toBe(true));
  });

  it('опоздания точек заданы заранее и одинаковы для каждого движка', () => {
    const first = createHouseSphereMotion(64, 4);
    const second = createHouseSphereMotion(64, 4);
    expect(first.particles.map((state) => [state.scatterDelay, state.gatherDelay])).toEqual(
      second.particles.map((state) => [state.scatterDelay, state.gatherDelay])
    );
    expect(first.perSquare).toBe(16);
  });

  it('при наведении квадрат сначала трескается — точки ещё ждут на местах', () => {
    const { motion, tick, hover } = createSimulation();
    hover(true);
    tick(0.08);
    expect(motion.squares.every((square) => square.crack > 0 && square.crack < 1)).toBe(true);
    LOGO_SQUARES.forEach((_, index) => expect(isHouseSquareSealed(motion, index)).toBe(false));
    tick(0.07);
    expect(motion.squares.every((square) => square.crack > 0.9)).toBe(true);
    expect(motion.particles.every((state) => state.travel === 0)).toBe(true);
    tick(0.05);
    expect(motion.squares.every((square) => square.crack === 1)).toBe(true);
  });

  it('затем точки собираются в сферу, и она разгоняется', () => {
    const { motion, tick, hover } = createSimulation();
    hover(true);
    tick(2);
    expect(motion.particles.every((state) => state.travel === 1 && state.shape === 1)).toBe(true);
    expect(motion.speed).toBeCloseTo(HOUSE_SPHERE_TIMING.spinSpeed, 1);
    expect(motion.spin).toBeGreaterThan(1);
    expect(isHouseSphereAtRest(motion)).toBe(false);
  });

  it('после ухода курсора сфера тормозит, точки возвращаются, квадраты запечатываются', () => {
    const { motion, tick, hover, particles } = createSimulation();
    hover(true);
    tick(2);
    const fullSpeed = motion.speed;
    const spinAtLeave = motion.spin;

    hover(false);
    tick(0.3);
    // Ещё вращается, но медленнее; точки в пути, квадраты держатся раскрытыми
    expect(motion.speed).toBeGreaterThan(0);
    expect(motion.speed).toBeLessThan(fullSpeed);
    expect(motion.spin).toBeGreaterThan(spinAtLeave);
    expect(motion.particles.some((state) => state.travel > 0)).toBe(true);
    expect(motion.squares.every((square) => square.crack === 1)).toBe(true);

    tick(1.7);
    expect(motion.particles.every((state) => state.travel === 0 && state.shape === 0)).toBe(true);
    expect(motion.squares.every((square) => square.crack === 0)).toBe(true);
    expect(motion.speed).toBe(0);
    expect(isHouseSphereAtRest(motion)).toBe(true);
    // Плитки снова лежат точно в квадратах
    sampleAll(particles, motion).forEach((sample) => expect(sample.path).not.toMatch(/NaN/));
  });

  it('скорость меняется плавно — без рывков между кадрами', () => {
    const { motion, tick, hover } = createSimulation();
    hover(true);
    let previous = 0;
    for (let frame = 0; frame < 200; frame += 1) {
      if (frame === 120) hover(false);
      tick(FRAME);
      // Единственный «рывок» — обнуление в самом конце, когда все точки уже дома и вращение не видно
      if (!isHouseSphereAtRest(motion)) {
        expect(Math.abs(motion.speed - previous)).toBeLessThan(0.1);
      }
      previous = motion.speed;
    }
  });

  it('быстрый уход: если точки не успели улететь, квадрат просто закрывается', () => {
    const { motion, tick, hover } = createSimulation();
    hover(true);
    tick(HOUSE_SPHERE_TIMING.crackOpen * 0.75);
    expect(motion.squares[0].crack).toBeGreaterThan(0);
    expect(motion.particles.every((state) => state.travel === 0)).toBe(true);
    hover(false);
    tick(0.3);
    expect(isHouseSphereAtRest(motion)).toBe(true);
  });

  it('повторное наведение в полёте разворачивает точки без скачка', () => {
    const { motion, tick, hover, particles } = createSimulation();
    hover(true);
    tick(0.5);
    const inFlight = motion.particles.filter((state) => state.travel > 0 && state.travel < 1);
    expect(inFlight.length).toBeGreaterThan(10);

    const position = (sample: HouseSphereSample) => bounds(pathPoints(sample.path));
    const before = sampleAll(particles, motion).map(position);
    tick(2 * FRAME);
    const cruising = sampleAll(particles, motion).map(position);
    hover(false);
    tick(2 * FRAME);
    const afterLeave = sampleAll(particles, motion).map(position);
    hover(true);
    tick(2 * FRAME);
    const afterReturn = sampleAll(particles, motion).map(position);

    const displacement = (from: typeof before, to: typeof cruising) =>
      Math.max(
        ...from.map((box, index) => Math.hypot(box.left - to[index].left, box.top - to[index].top))
      );
    const normalMove = displacement(before, cruising);
    expect(displacement(cruising, afterLeave)).toBeLessThan(normalMove * 2 + 0.5);
    expect(displacement(afterLeave, afterReturn)).toBeLessThan(normalMove * 2 + 0.5);
    sampleAll(particles, motion).forEach((sample) => expect(sample.path).not.toMatch(/NaN/));

    // И до конца: сфера снова собирается, а после ухода логотип возвращается в покой
    tick(2);
    expect(motion.particles.every((state) => state.travel === 1)).toBe(true);
    hover(false);
    tick(2);
    expect(isHouseSphereAtRest(motion)).toBe(true);
  });

  it('долгая пауза между кадрами не ломает состояние', () => {
    const { motion, particles } = createSimulation();
    setHouseSphereHover(motion, true, 100);
    advanceHouseSphere(motion, 105, 5);
    expect(motion.particles.every((state) => state.travel === 1)).toBe(true);
    sampleAll(particles, motion).forEach((sample) => expect(sample.path).not.toMatch(/NaN/));
    setHouseSphereHover(motion, false, 110);
    advanceHouseSphere(motion, 115, 5);
    expect(motion.speed).toBe(0);
    expect(isHouseSphereAtRest(motion)).toBe(true);
  });
});

describe('nextHouseSphereShow', () => {
  it('первый показ начинается через 5 секунд после загрузки и длится 5 секунд', () => {
    expect(HOUSE_SPHERE_TIMING.showDelay).toBe(5);
    expect(HOUSE_SPHERE_TIMING.showDuration).toBe(5);
    expect(nextHouseSphereShow(0)).toEqual({ from: 5, until: 10 });
  });

  it('показы повторяются каждые 60 секунд', () => {
    expect(HOUSE_SPHERE_TIMING.showEvery).toBe(60);
    for (const from of [65, 125, 185]) {
      expect(nextHouseSphereShow(from)).toEqual({ from, until: from + 5 });
    }
  });

  it('пока показа нет — ближайший будущий: до первого показа и в паузе между показами', () => {
    expect(nextHouseSphereShow(4.9)).toEqual({ from: 5, until: 10 });
    expect(nextHouseSphereShow(10)).toEqual({ from: 65, until: 70 });
    expect(nextHouseSphereShow(64.9)).toEqual({ from: 65, until: 70 });
  });

  it('во время показа — его окно, до последней секунды', () => {
    expect(nextHouseSphereShow(5)).toEqual({ from: 5, until: 10 });
    expect(nextHouseSphereShow(9.9)).toEqual({ from: 5, until: 10 });
    expect(nextHouseSphereShow(69.9)).toEqual({ from: 65, until: 70 });
  });
});

describe('показ сферы по расписанию', () => {
  it('сфера собирается без наведения, держится 5 секунд и складывается', () => {
    const { motion, tick, show, particles, now } = createSimulation();
    show(now + HOUSE_SPHERE_TIMING.showDuration);
    expect(motion.hovering).toBe(false);

    tick(2);
    expect(motion.particles.every((state) => state.travel === 1 && state.shape === 1)).toBe(true);
    expect(motion.speed).toBeCloseTo(HOUSE_SPHERE_TIMING.spinSpeed, 1);

    // За полсекунды до конца сфера ещё вращается
    tick(HOUSE_SPHERE_TIMING.showDuration - 2 - 0.5);
    expect(motion.particles.every((state) => state.travel === 1)).toBe(true);
    expect(isHouseSphereAtRest(motion)).toBe(false);

    // После — тормозит, и точки возвращаются в квадраты
    tick(2);
    expect(motion.particles.every((state) => state.travel === 0 && state.shape === 0)).toBe(true);
    expect(motion.squares.every((square) => square.crack === 0)).toBe(true);
    expect(isHouseSphereAtRest(motion)).toBe(true);
    sampleAll(particles, motion).forEach((sample) => expect(sample.path).not.toMatch(/NaN/));
  });

  it('показы идут по расписанию: в каждом окне сфера собирается, между окнами логотип в покое', () => {
    const simulation = createSimulation();
    const pageLoadedAt = simulation.now;
    const starts = [];
    let upcoming = nextHouseSphereShow(0);

    for (let repeat = 0; repeat < 3; repeat += 1) {
      // До начала показа логотип в покое
      simulation.tick(upcoming.from - (simulation.now - pageLoadedAt));
      expect(isHouseSphereAtRest(simulation.motion)).toBe(true);
      starts.push(upcoming.from);
      simulation.show(pageLoadedAt + upcoming.until);

      simulation.tick(1.5);
      expect(simulation.motion.particles.every((state) => state.travel === 1)).toBe(true);
      // За полсекунды до конца показа сфера ещё вращается
      simulation.tick(HOUSE_SPHERE_TIMING.showDuration - 1.5 - 0.5);
      expect(isHouseSphereAtRest(simulation.motion)).toBe(false);

      // Показ закончился — точки вернулись, и логотип снова в покое
      simulation.tick(2);
      expect(isHouseSphereAtRest(simulation.motion)).toBe(true);

      upcoming = nextHouseSphereShow(upcoming.until);
    }
    expect(starts).toEqual([5, 65, 125]);
  });

  it('наведение во время показа держит сферу и после его конца', () => {
    const { motion, tick, hover, show, now } = createSimulation();
    show(now + HOUSE_SPHERE_TIMING.showDuration);
    tick(3);
    hover(true);
    // Показ закончился, но курсор ещё на домике
    tick(5);
    expect(motion.particles.every((state) => state.travel === 1)).toBe(true);
    expect(isHouseSphereAtRest(motion)).toBe(false);

    hover(false);
    tick(2);
    expect(isHouseSphereAtRest(motion)).toBe(true);
  });

  it('уход курсора во время показа не сворачивает сферу досрочно', () => {
    const { motion, tick, hover, show, now } = createSimulation();
    show(now + HOUSE_SPHERE_TIMING.showDuration);
    tick(2);
    hover(true);
    hover(false);
    tick(1);
    expect(motion.particles.every((state) => state.travel === 1)).toBe(true);
    expect(isHouseSphereAtRest(motion)).toBe(false);
  });
});

describe('sampleHouseSphere', () => {
  it('в покое плитка — точная клетка квадрата', () => {
    const { particles, motion } = createSimulation();
    const middle = particles[1 * HOUSE_SPHERE_GRID + 1];
    const sample: HouseSphereSample = { path: '', opacity: 1, front: true };
    sampleHouseSphere(middle, motion.particles[5], 0, houseSphereFrame(0), sample);
    const left = middle.homeX - middle.tileWidth / 2;
    const top = middle.homeY - middle.tileHeight / 2;
    expect(sample.path).toBe(
      `M${left.toFixed(2)} ${top.toFixed(2)}` +
        `H${(left + middle.tileWidth).toFixed(2)}` +
        `V${(top + middle.tileHeight).toFixed(2)}` +
        `H${left.toFixed(2)}V${top.toFixed(2)}Z`
    );
    expect(sample.opacity).toBe(1);
    expect(sample.front).toBe(true);
  });

  it('трещины уменьшают плитку вокруг её центра и скругляют углы', () => {
    const { particles, motion } = createSimulation();
    const tile = particles[1 * HOUSE_SPHERE_GRID + 1];
    const sample: HouseSphereSample = { path: '', opacity: 1, front: true };
    const frame = houseSphereFrame(0);
    sampleHouseSphere(tile, motion.particles[5], 0, frame, sample);
    const whole = bounds(pathPoints(sample.path));
    sampleHouseSphere(tile, motion.particles[5], 1, frame, sample);
    const cracked = bounds(pathPoints(sample.path));
    // Координаты в path округлены до 0.01 — поэтому допуск 0.05
    expect(cracked.left + cracked.right).toBeCloseTo(whole.left + whole.right, 1);
    expect(cracked.top + cracked.bottom).toBeCloseTo(whole.top + whole.bottom, 1);
    expect(cracked.right - cracked.left).toBeLessThan(whole.right - whole.left);
    expect(sample.path.match(/A/g)).toHaveLength(4);
  });

  /** Окружность точки: центр и радиус по её path. */
  function circleOf(sample: HouseSphereSample) {
    const box = bounds(pathPoints(sample.path));
    return {
      x: (box.left + box.right) / 2,
      y: (box.top + box.bottom) / 2,
      radius: (box.right - box.left) / 2,
    };
  }

  it('на сфере точка — круг', () => {
    const { particles, motion, tick, hover } = createSimulation();
    hover(true);
    tick(2);
    for (const sample of sampleAll(particles, motion)) {
      expect(sample.path.match(/A/g)).toHaveLength(4);
      const box = bounds(pathPoints(sample.path));
      expect(Math.abs(box.right - box.left - (box.bottom - box.top))).toBeLessThan(0.02);
      const circle = circleOf(sample);
      for (const point of pathPoints(sample.path)) {
        expect(Math.hypot(point.x - circle.x, point.y - circle.y)).toBeCloseTo(circle.radius, 1);
      }
    }
  });

  it('дальние точки бледнее и мельче, ближние — ярче и крупнее', () => {
    const { particles, motion, tick, hover } = createSimulation();
    hover(true);
    tick(2);
    const samples = sampleAll(particles, motion);
    const back = samples.filter((sample) => !sample.front);
    const front = samples.filter((sample) => sample.front);
    expect(back.length).toBeGreaterThan(8);
    expect(front.length).toBeGreaterThan(8);
    const average = (values: number[]) =>
      values.reduce((sum, value) => sum + value, 0) / values.length;
    expect(average(back.map((sample) => sample.opacity))).toBeLessThan(
      average(front.map((sample) => sample.opacity))
    );
    expect(average(back.map((sample) => circleOf(sample).radius))).toBeLessThan(
      average(front.map((sample) => circleOf(sample).radius))
    );
    for (const sample of back) expect(sample.opacity).toBeLessThan(0.8);
    for (const sample of front) expect(sample.opacity).toBeGreaterThanOrEqual(0.8);
  });

  it('сфера со всеми точками помещается внутри контура домика при любом повороте', () => {
    const { particles, motion, tick, hover } = createSimulation();
    hover(true);
    tick(2);
    // Внутренние границы домика из HOUSE_PATH: стены, пол и скаты крыши (45°)
    const tolerance = 0.05;
    for (let step = 0; step < 21; step += 1) {
      motion.spin = step * 0.3;
      const frame = houseSphereFrame(motion.spin);
      for (const [index, particle] of particles.entries()) {
        const sample: HouseSphereSample = { path: '', opacity: 1, front: true };
        sampleHouseSphere(particle, motion.particles[index], 1, frame, sample);
        const { x, y, radius } = circleOf(sample);
        expect(x - radius).toBeGreaterThanOrEqual(6.96 - tolerance);
        expect(x + radius).toBeLessThanOrEqual(192.46 + tolerance);
        expect(y + radius).toBeLessThanOrEqual(230.83 + tolerance);
        expect((x + y - 103.41) / Math.SQRT2).toBeGreaterThanOrEqual(radius - tolerance);
        expect((95.97 - x + y) / Math.SQRT2).toBeGreaterThanOrEqual(radius - tolerance);
      }
    }
  });
});
