import {
  type DissolveChip,
  type DissolveGrid,
  type DissolveParticle,
  type DissolvePhoto,
  type DissolvePlan,
  type DissolveRect,
  HERO_DISSOLVE,
  buildDissolveGrid,
  buildDissolvePlan,
  containRect,
  createDissolveChip,
  dissolveCrack,
  dissolveFrameRect,
  sampleDissolve,
} from './heroDissolveEngine';

/** Квадратное фото 800×800, вписанное в рамку слайда со стороной 400. */
const BOX = 400;
const PHOTO = containRect({ width: 800, height: 800 }, dissolveFrameRect(BOX));

/** Фото одного цвета на всей сетке (alpha = 255 — клетка занята). */
function solidPhoto(rect: DissolveRect, grid: DissolveGrid, [red, green, blue]: number[]) {
  const colors = new Uint8ClampedArray(grid.cols * grid.rows * 4);
  for (let cell = 0; cell < grid.cols * grid.rows; cell += 1) {
    colors.set([red, green, blue, 255], cell * 4);
  }
  return { rect, colors };
}

/** Два фото одного размера: по квадратику на клетку. */
function createPlan() {
  const grid = buildDissolveGrid([PHOTO, PHOTO]);
  return buildDissolvePlan(
    solidPhoto(PHOTO, grid, [200, 40, 40]),
    solidPhoto(PHOTO, grid, [40, 40, 200]),
    grid
  );
}

/** Фото, накрытое клетками только там, где его центр внутри прямоугольника. */
function clippedPhoto(rect: DissolveRect, grid: DissolveGrid, color: number[]): DissolvePhoto {
  const colors = new Uint8ClampedArray(grid.cols * grid.rows * 4);
  for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      const x = grid.left + (col + 0.5) * grid.cellWidth;
      const y = grid.top + (row + 0.5) * grid.cellHeight;
      const inside =
        x >= rect.left && x < rect.left + rect.width && y >= rect.top && y < rect.top + rect.height;
      if (inside) colors.set([...color, 255], (row * grid.cols + col) * 4);
    }
  }
  return { rect, colors };
}

/** Широкое и высокое фото: у каждого есть клетки, которых нет у другого. */
const WIDE: DissolveRect = { left: 50, top: 125, width: 300, height: 150 };
const TALL: DissolveRect = { left: 100, top: 0, width: 200, height: 400 };
/** Их общая часть. */
const SHARED: DissolveRect = { left: 100, top: 125, width: 200, height: 150 };

function createMixedPlan() {
  const grid = buildDissolveGrid([WIDE, TALL]);
  return buildDissolvePlan(
    clippedPhoto(WIDE, grid, [10, 20, 30]),
    clippedPhoto(TALL, grid, [200, 210, 220]),
    grid
  );
}

const sample = (plan: DissolvePlan, index: number, time: number) => {
  const chip = createDissolveChip();
  sampleDissolve(plan, index, time, dissolveCrack(time), chip);
  return chip;
};

const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

const inside = (value: number, min: number, max: number) =>
  value >= min - 1e-9 && value <= max + 1e-9;

/** Число квадратиков, для которых в момент `at` проверка не выполняется. */
function countBroken(
  plan: DissolvePlan,
  at: (particle: DissolveParticle) => number,
  check: (chip: DissolveChip, particle: DissolveParticle) => boolean
) {
  let broken = 0;
  for (const [index, particle] of plan.particles.entries()) {
    if (!check(sample(plan, index, at(particle)), particle)) broken += 1;
  }
  return broken;
}

const isColor = (chip: DissolveChip, red: number, green: number, blue: number) =>
  chip.red === red && chip.green === green && chip.blue === blue;

describe('dissolveFrameRect', () => {
  it('рамка фото — та же доля рамки слайд-шоу, что слайд карусели, по центру', () => {
    expect(dissolveFrameRect(400)).toEqual({ left: 50, top: 0, width: 300, height: 400 });
  });
});

describe('containRect', () => {
  const frame = dissolveFrameRect(400);

  it('квадратное фото вписывается по ширине и стоит по центру рамки', () => {
    const rect = containRect({ width: 800, height: 800 }, frame);
    expect(rect.width).toBe(300);
    expect(rect.height).toBe(300);
    expect(rect.left + rect.width / 2).toBe(200);
    expect(rect.top + rect.height / 2).toBe(200);
  });

  it('высокое фото вписывается по высоте, широкое — по ширине', () => {
    const tall = containRect({ width: 600, height: 1200 }, frame);
    expect(tall.height).toBe(400);
    expect(tall.width).toBe(200);
    expect(tall.top).toBe(0);

    const wide = containRect({ width: 1600, height: 800 }, frame);
    expect(wide.width).toBe(300);
    expect(wide.height).toBe(150);
    expect(wide.left).toBe(50);
  });
});

describe('buildDissolveGrid', () => {
  it('клетки примерно targetPx и квадратные, сетка покрывает оба фото', () => {
    const wide = { left: 10, top: 50, width: 300, height: 150 };
    const tall = { left: 100, top: 0, width: 200, height: 400 };
    const grid = buildDissolveGrid([wide, tall]);

    expect(grid).toMatchObject({ left: 10, top: 0, width: 300, height: 400 });
    expect(grid.cols).toBe(Math.round(300 / HERO_DISSOLVE.chip.targetPx));
    expect(grid.rows).toBe(Math.round(400 / grid.cellWidth));
    // Квадратные с точностью округления числа строк
    expect(Math.abs(grid.cellWidth - grid.cellHeight)).toBeLessThan(grid.cellWidth * 0.05);
    // Крайние клетки не выходят за сетку
    expect(grid.left + grid.cols * grid.cellWidth).toBeCloseTo(310, 9);
    expect(grid.top + grid.rows * grid.cellHeight).toBeCloseTo(400, 9);
  });

  it('очень крупное фото не даёт больше max клеток по стороне', () => {
    const grid = buildDissolveGrid([{ left: 0, top: 0, width: 4000, height: 4000 }]);
    expect(grid.cols).toBe(HERO_DISSOLVE.chip.max);
    expect(grid.rows).toBe(HERO_DISSOLVE.chip.max);
  });

  it('на большом экране фото распадается примерно на 30 тысяч квадратиков — больше не тянет браузер', () => {
    // Рамка слайд-шоу 562 px — как на десктопе с шириной контейнера 1280
    const grid = buildDissolveGrid([dissolveFrameRect(562)]);
    expect(grid.cols).toBe(151);
    expect(grid.rows).toBe(201);
    expect(grid.cols * grid.rows).toBe(30351);
  });
});

describe('buildDissolvePlan', () => {
  it('одинаковые фото: по квадратику на каждую клетку, все уходят и возвращаются', () => {
    const plan = createPlan();

    expect(plan.particles.length).toBeGreaterThan(HERO_DISSOLVE.chip.min ** 2);
    expect(plan.particles.every((p) => p.hasFrom && p.hasTo)).toBe(true);
    // Цвета — исходного и нового фото
    expect(plan.particles[0]).toMatchObject({
      fromRed: 200,
      fromGreen: 40,
      fromBlue: 40,
      toBlue: 200,
    });
  });

  it('границы квадратика — его фото с отступом в половину клетки', () => {
    const plan = createPlan();
    const cell = plan.particles[0].cellWidth;

    expect(plan.rect).toEqual({ left: 50, top: 50, width: 300, height: 300 });
    const off = plan.particles.filter(({ bounds }) => {
      const held =
        near(bounds.left, 50 + cell / 2) &&
        near(bounds.right, 350 - cell / 2) &&
        near(bounds.top, 50 + cell / 2) &&
        near(bounds.bottom, 350 - cell / 2);
      return !held;
    }).length;
    expect(off).toBe(0);
  });

  it('клетки за пределами обоих фото не получают квадрата, клетки только одного фото — получают', () => {
    const plan = createMixedPlan();
    const onlyFrom = plan.particles.filter((p) => p.hasFrom && !p.hasTo);
    const onlyTo = plan.particles.filter((p) => !p.hasFrom && p.hasTo);

    expect(onlyFrom.length).toBeGreaterThan(0);
    expect(onlyTo.length).toBeGreaterThan(0);
    // У квадратика, которого в одном из фото не было, оба цвета одинаковые — он не меняет цвет
    const recolored = [...onlyFrom, ...onlyTo].filter(
      (p) => p.fromRed !== p.toRed || p.fromGreen !== p.toGreen || p.fromBlue !== p.toBlue
    ).length;
    expect(recolored).toBe(0);
  });

  it('квадратик смещается не раньше трещины, а план заканчивается, когда последний сядет и закроет зазор', () => {
    const plan = createPlan();
    const { crack, revealLead } = HERO_DISSOLVE.timing;

    const broken = plan.particles.filter((particle) => {
      const ordered =
        particle.leaveAt >= crack &&
        particle.arriveAt === particle.leaveAt + particle.burstDuration &&
        particle.landAt >= particle.arriveAt + particle.gatherDuration &&
        // Цвет меняется, когда квадратик возвращается на место
        particle.swapAt >= particle.arriveAt &&
        particle.swapAt <= particle.landAt;
      return !ordered;
    }).length;
    expect(broken).toBe(0);
    const lastLanding = Math.max(...plan.particles.map((p) => p.landAt));
    expect(plan.doneAt).toBeCloseTo(lastLanding + HERO_DISSOLVE.timing.close, 9);
    expect(plan.revealAt).toBeCloseTo(lastLanding - revealLead, 9);
    expect(plan.revealAt).toBeGreaterThan(crack);
  });

  it('у фото разных пропорций квадратик остаётся в пределах того фото, где он есть', () => {
    const plan = createMixedPlan();
    const first = plan.particles[0];
    const cell = Math.min(first.cellWidth, first.cellHeight);
    const boundsOf = (rect: DissolveRect) => ({
      left: rect.left + cell / 2,
      right: rect.left + rect.width - cell / 2,
      top: rect.top + cell / 2,
      bottom: rect.top + rect.height - cell / 2,
    });
    const wide = boundsOf(WIDE);
    const tall = boundsOf(TALL);
    const shared = boundsOf(SHARED);
    let escaped = 0;

    for (const particle of plan.particles) {
      // В обоих фото — их общая часть, только в одном — это фото
      const own = particle.hasFrom && particle.hasTo ? shared : particle.hasFrom ? wide : tall;
      const { bounds } = particle;
      const held =
        near(bounds.left, Math.min(own.left, particle.x)) &&
        near(bounds.top, Math.min(own.top, particle.y)) &&
        near(bounds.right, Math.max(own.right, particle.x)) &&
        near(bounds.bottom, Math.max(own.bottom, particle.y)) &&
        inside(particle.scatterX, own.left, own.right) &&
        inside(particle.scatterY, own.top, own.bottom);
      if (!held) escaped += 1;
    }
    expect(escaped).toBe(0);
  });

  it('смещение короткое и в случайную сторону — общего движения к краям нет', () => {
    const plan = createPlan();
    const { driftCells, minDrift } = HERO_DISSOLVE.shape;
    const reach = driftCells * plan.particles[0].cellWidth;
    const centerX = PHOTO.left + PHOTO.width / 2;
    const centerY = PHOTO.top + PHOTO.height / 2;
    let sumX = 0;
    let sumY = 0;
    // Составляющая смещения «от центра фото»: у разлёта к краям она была бы положительной
    let sumOutward = 0;
    let wrongLength = 0;

    for (const particle of plan.particles) {
      const dx = particle.scatterX - particle.x;
      const dy = particle.scatterY - particle.y;
      const travel = Math.hypot(dx, dy);
      if (travel > reach + 1e-9 || travel < reach * minDrift - 1e-9) wrongLength += 1;
      sumX += dx;
      sumY += dy;
      const radius = Math.hypot(particle.x - centerX, particle.y - centerY);
      if (radius > 1e-9) {
        sumOutward += (dx * (particle.x - centerX) + dy * (particle.y - centerY)) / radius;
      }
    }
    // Путь — от minDrift до driftCells клеток, у всех квадратиков
    expect(wrongLength).toBe(0);
    const count = plan.particles.length;
    const tolerance = reach * 0.1;
    expect(Math.abs(sumX / count)).toBeLessThan(tolerance);
    expect(Math.abs(sumY / count)).toBeLessThan(tolerance);
    expect(Math.abs(sumOutward / count)).toBeLessThan(tolerance);
  });

  it('у края фото квадратик смещается так же далеко, но не наружу', () => {
    const plan = createPlan();
    const { driftCells, minDrift } = HERO_DISSOLVE.shape;
    const reach = driftCells * plan.particles[0].cellWidth;
    const atEdge = plan.particles.filter((p) => p.bounds.left === p.x || p.bounds.right === p.x);
    expect(atEdge.length).toBeGreaterThan(100);

    let broken = 0;
    for (const particle of atEdge) {
      const travel = Math.hypot(particle.scatterX - particle.x, particle.scatterY - particle.y);
      // Край не укорачивает путь: квадратик столько же уходит в обратную сторону
      if (!inside(particle.scatterX, particle.bounds.left, particle.bounds.right)) broken += 1;
      if (travel < reach * minDrift - 1e-9) broken += 1;
    }
    expect(broken).toBe(0);
  });

  it('план детерминирован: тот же переход — тот же распад', () => {
    const first = createPlan();
    const second = createPlan();
    expect(second.particles).toEqual(first.particles);
  });
});

describe('sampleDissolve', () => {
  const sitsHome = (chip: DissolveChip, particle: DissolveParticle) =>
    chip.x === particle.x &&
    chip.y === particle.y &&
    chip.width === particle.cellWidth &&
    chip.height === particle.cellHeight &&
    chip.alpha === 1;

  it('в начале перехода квадратики стоят по местам целыми клетками исходного фото', () => {
    const plan = createPlan();

    expect(
      countBroken(
        plan,
        () => 0,
        (chip, particle) => sitsHome(chip, particle) && chip.mix === 0
      )
    ).toBe(0);
    expect(sample(plan, 0, 0)).toMatchObject({ red: 200, green: 40, blue: 40, mix: 0, alpha: 1 });
  });

  it('трещина открывается: на месте квадратик мельчает, но не двигается', () => {
    const plan = createPlan();
    const particle = plan.particles[0];
    const chip = sample(plan, 0, HERO_DISSOLVE.timing.crack * 0.5);

    expect(chip.x).toBe(particle.x);
    expect(chip.y).toBe(particle.y);
    expect(chip.width).toBeLessThan(particle.cellWidth);
    expect(chip.width).toBeGreaterThan(particle.cellWidth * (1 - HERO_DISSOLVE.shape.crackShrink));
    expect(chip.mix).toBe(0);
  });

  it('в конце перехода все квадратики на местах целыми клетками нового фото', () => {
    const plan = createPlan();

    expect(
      countBroken(
        plan,
        () => plan.doneAt,
        (chip, particle) => sitsHome(chip, particle) && chip.mix === 1
      )
    ).toBe(0);
    expect(sample(plan, 0, plan.doneAt)).toMatchObject({ red: 40, green: 40, blue: 200 });
  });

  it('смещение заканчивается в точке, откуда начинается возврат', () => {
    const plan = createPlan();

    // В рассыпанной массе квадратик ещё цвета исходного фото — цвет он меняет на возврате
    expect(
      countBroken(
        plan,
        (particle) => particle.arriveAt,
        (chip, particle) =>
          near(chip.x, particle.scatterX) &&
          near(chip.y, particle.scatterY) &&
          chip.width < particle.cellWidth &&
          (particle.swapAt <= particle.arriveAt || chip.mix === 0)
      )
    ).toBe(0);
  });

  it('в пути квадратик мельче клетки', () => {
    const plan = createPlan();
    const { flightMin, flightMax } = HERO_DISSOLVE.shape;

    expect(
      countBroken(
        plan,
        (particle) => particle.leaveAt + particle.burstDuration,
        (chip, particle) =>
          chip.width <= particle.cellWidth * flightMax + 1e-9 &&
          chip.width >= particle.cellWidth * flightMin - 1e-9 &&
          chip.alpha === 1
      )
    ).toBe(0);
  });

  it('квадратик меняет цвет нового фото в момент возврата — разом, вразнобой', () => {
    const plan = createPlan();

    expect(
      countBroken(
        plan,
        (particle) => particle.swapAt - 1e-6,
        (chip) => chip.mix === 0 && isColor(chip, 200, 40, 40)
      )
    ).toBe(0);
    expect(
      countBroken(
        plan,
        (particle) => particle.swapAt,
        (chip) => chip.mix === 1 && isColor(chip, 40, 40, 200)
      )
    ).toBe(0);
    // Моменты смены разбросаны по времени возврата, а не совпадают — фото перетекает в новое плавно
    const swapTimes = new Set(
      plan.particles.filter((_, index) => index % 50 === 0).map((p) => Math.round(p.swapAt * 100))
    );
    expect(swapTimes.size).toBeGreaterThan(20);
  });

  it('ни в одном кадре центр квадратика не выходит за границы своего фото', () => {
    const chip = createDissolveChip();
    let checked = 0;
    let outside = 0;

    for (const plan of [createPlan(), createMixedPlan()]) {
      plan.particles.forEach((particle, index) => {
        // Каждая седьмая клетка и 30 кадров в секунду: всех не проверить за разумное время
        if (index % 7 !== 0) return;
        const { left, right, top, bottom } = particle.bounds;
        for (let time = 0; time <= plan.doneAt; time += 1 / 30) {
          sampleDissolve(plan, index, time, dissolveCrack(time), chip);
          checked += 1;
          if (!inside(chip.x, left, right) || !inside(chip.y, top, bottom)) outside += 1;
        }
      });
    }

    expect(checked).toBeGreaterThan(10000);
    expect(outside).toBe(0);
  });

  it('движение без скачков: соседние кадры отличаются меньше чем на половину клетки', () => {
    const plan = createPlan();
    const frame = 1 / 240;
    const chip = createDissolveChip();
    let maxStep = 0;
    let maxSizeStep = 0;
    let allFinite = true;
    let checked = 0;

    plan.particles.forEach((particle, index) => {
      // Каждая десятая клетка: скачок виден на любом квадратике
      if (index % 10 !== 0) return;
      let previous = sample(plan, index, 0);
      for (let time = frame; time <= plan.doneAt + frame; time += frame) {
        sampleDissolve(plan, index, time, dissolveCrack(time), chip);
        allFinite =
          allFinite && [chip.x, chip.y, chip.width, chip.height, chip.alpha].every(Number.isFinite);
        maxStep = Math.max(maxStep, Math.hypot(chip.x - previous.x, chip.y - previous.y));
        maxSizeStep = Math.max(maxSizeStep, Math.abs(chip.width - previous.width));
        previous = { ...previous, x: chip.x, y: chip.y, width: chip.width };
        checked += 1;
      }
    });

    expect(checked).toBeGreaterThan(1000);
    expect(allFinite).toBe(true);
    expect(maxStep).toBeLessThan(plan.particles[0].cellWidth / 2);
    expect(maxSizeStep).toBeLessThan(plan.particles[0].cellWidth / 2);
  });

  it('квадратик, которого не было в исходном фото, проявляется в рассыпанной массе и садится на место', () => {
    const plan = createMixedPlan();
    const spawned = plan.particles.findIndex((p) => !p.hasFrom && p.hasTo);
    const particle = plan.particles[spawned];

    expect(sample(plan, spawned, 0).alpha).toBe(0);
    expect(sample(plan, spawned, particle.arriveAt).alpha).toBe(0);
    const appearing = sample(plan, spawned, particle.arriveAt + particle.gatherDuration * 0.2);
    expect(appearing.alpha).toBeGreaterThan(0);
    expect(appearing.alpha).toBeLessThan(1);
    expect(sample(plan, spawned, plan.doneAt)).toMatchObject({
      x: particle.x,
      alpha: 1,
      red: 200,
    });
  });

  it('квадратик, которого нет в новом фото, остаётся в стороне и тает', () => {
    const plan = createMixedPlan();
    const leaving = plan.particles.findIndex((p) => p.hasFrom && !p.hasTo);
    const particle = plan.particles[leaving];

    expect(sample(plan, leaving, particle.arriveAt).alpha).toBe(1);
    const fading = sample(plan, leaving, particle.arriveAt + particle.gatherDuration * 0.5);
    expect(fading.x).toBeCloseTo(particle.scatterX, 9);
    expect(fading.alpha).toBeLessThan(1);
    expect(fading.alpha).toBeGreaterThan(0);
    expect(sample(plan, leaving, particle.landAt + HERO_DISSOLVE.timing.close).alpha).toBe(0);
  });

  it('на месте квадратик не сдвигается, даже если его клетка чуть за краем фото', () => {
    const grid = buildDissolveGrid([PHOTO, PHOTO]);
    // Новое фото ниже исходного: верхний ряд клеток остаётся занятым, хотя его центр уже над фото
    const shorter: DissolveRect = {
      ...PHOTO,
      top: PHOTO.top + grid.cellHeight * 0.75,
      height: PHOTO.height - grid.cellHeight * 0.75,
    };
    const plan = buildDissolvePlan(
      solidPhoto(PHOTO, grid, [200, 40, 40]),
      solidPhoto(shorter, grid, [40, 40, 200]),
      grid
    );
    const topRow = plan.particles.slice(0, grid.cols);
    expect(topRow.every((p) => p.y < shorter.top)).toBe(true);

    let lifted = 0;
    topRow.forEach((particle, index) => {
      // Выше своего места квадратик не поднимается — там уже нет фото, в котором он есть
      for (let time = 0; time <= plan.doneAt; time += 1 / 60) {
        if (sample(plan, index, time).y < particle.y - 1e-9) lifted += 1;
      }
    });
    expect(lifted).toBe(0);
  });
});
