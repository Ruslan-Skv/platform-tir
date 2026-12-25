/**
 * Растр перехода: квадратики пишутся прямо в пиксели. Здесь проверяем счёт покрытия краёв —
 * сглаживание, стык соседних квадратиков и прозрачность.
 */
import { buildDissolveColors, createDissolveRaster } from './heroDissolveCanvas';
import {
  type DissolvePhoto,
  type DissolvePlan,
  buildDissolveGrid,
  buildDissolvePlan,
  containRect,
  dissolveFrameRect,
} from './heroDissolveEngine';

const RED = [200, 40, 40];
const BLUE = [40, 40, 200];
const EMPTY = [0, 0, 0, 0];

/** Растр 6×4 px; пиксели читаем как RGBA. */
function createRaster() {
  const width = 6;
  const height = 4;
  let image: ImageData;
  const putImageData = jest.fn();
  const context = {
    canvas: { width, height },
    createImageData: (w: number, h: number) => {
      image = { data: new Uint8ClampedArray(w * h * 4) } as ImageData;
      return image;
    },
    putImageData,
  } as unknown as CanvasRenderingContext2D;
  const raster = createDissolveRaster(context);
  if (!raster) throw new Error('Растр не создался');
  return {
    raster,
    context,
    putImageData,
    /** RGBA пикселя (x, y). */
    pixel: (x: number, y: number) =>
      Array.from(image.data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)),
  };
}

/** Цвет квадрата в палитре перехода — как его упакует компонент для растра. */
function colorOf([red, green, blue]: number[]) {
  const colors = buildDissolveColors({
    particles: [{ fromRed: red, fromGreen: green, fromBlue: blue }],
  } as unknown as DissolvePlan);
  return colors.from[0];
}

describe('buildDissolveColors', () => {
  it('цвет каждой клетки — 32-битный пиксель: исходное и новое фото отдельно', () => {
    const photo = containRect({ width: 800, height: 800 }, dissolveFrameRect(400));
    const grid = buildDissolveGrid([photo, photo]);
    const solid = (color: number[]): DissolvePhoto => ({
      rect: photo,
      colors: new Uint8ClampedArray(grid.cols * grid.rows * 4).map((_, index) => color[index % 4]),
    });
    const colors = buildDissolveColors(
      buildDissolvePlan(solid([...RED, 255]), solid([...BLUE, 255]), grid)
    );
    const bytes = (list: Uint32Array) =>
      Array.from(new Uint8Array(list.buffer, list.byteOffset, 8));

    expect(bytes(colors.from)).toEqual([...RED, 255, ...RED, 255]);
    expect(bytes(colors.to)).toEqual([...BLUE, 255, ...BLUE, 255]);
  });
});

describe('DissolveRaster', () => {
  it('непрозрачный квадратик по целым пикселям записывается как есть', () => {
    const { raster, pixel } = createRaster();
    raster.draw(1, 1, 3, 3, colorOf(RED), 1);

    expect(pixel(1, 1)).toEqual([...RED, 255]);
    expect(pixel(2, 2)).toEqual([...RED, 255]);
    expect(pixel(0, 1)).toEqual(EMPTY);
    expect(pixel(3, 1)).toEqual(EMPTY);
    expect(pixel(1, 0)).toEqual(EMPTY);
  });

  it('край квадратика сглаживается: пиксель под краем наполовину прозрачен', () => {
    const { raster, pixel } = createRaster();
    raster.draw(1, 1, 2.5, 2, colorOf(RED), 1);

    expect(pixel(1, 1)).toEqual([...RED, 255]);
    expect(pixel(2, 1)).toEqual([...RED, 128]);
    expect(pixel(3, 1)).toEqual(EMPTY);
    expect(pixel(1, 2)).toEqual(EMPTY);
  });

  it('соседние квадратики делят пиксель без шва: он остаётся непрозрачным', () => {
    const { raster, pixel } = createRaster();
    raster.draw(1, 1, 1.5, 2, colorOf(RED), 1);
    raster.draw(1.5, 1, 2, 2, colorOf(BLUE), 1);

    const [red, , blue, alpha] = pixel(1, 1);
    expect(alpha).toBe(255);
    // Поровну красного и синего
    expect(Math.abs(red - blue)).toBeLessThanOrEqual(1);
    expect(red).toBeGreaterThan(100);
  });

  it('полупрозрачный квадратик гаснет пропорционально', () => {
    const { raster, pixel } = createRaster();
    raster.draw(1, 1, 2, 2, colorOf(RED), 0.5);

    expect(pixel(1, 1)).toEqual([...RED, 128]);
  });

  it('за краями фото квадратик не рисуется', () => {
    const { raster, pixel } = createRaster();
    raster.setClip(0, 0, 2, 2);
    raster.draw(1, 1, 3, 3, colorOf(RED), 1);

    expect(pixel(1, 1)).toEqual([...RED, 255]);
    expect(pixel(2, 1)).toEqual(EMPTY);
    expect(pixel(1, 2)).toEqual(EMPTY);
  });

  it('clear очищает растр, flush выкладывает его на canvas одним кадром', () => {
    const { raster, context, putImageData, pixel } = createRaster();
    raster.draw(0, 0, 6, 4, colorOf(RED), 1);
    raster.flush(context);
    expect(putImageData).toHaveBeenCalledTimes(1);
    expect(putImageData.mock.calls[0][1]).toBe(0);

    raster.clear();
    expect(pixel(3, 2)).toEqual(EMPTY);
  });

  it('без ра스트ра — null: canvas нулевого размера или контекст без createImageData', () => {
    expect(
      createDissolveRaster({
        canvas: { width: 0, height: 0 },
      } as unknown as CanvasRenderingContext2D)
    ).toBeNull();
    const broken = {
      canvas: { width: 4, height: 4 },
      createImageData: () => {
        throw new Error('no memory');
      },
    } as unknown as CanvasRenderingContext2D;
    expect(createDissolveRaster(broken)).toBeNull();
  });
});
