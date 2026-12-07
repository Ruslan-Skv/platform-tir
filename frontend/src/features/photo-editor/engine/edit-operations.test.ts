import { DEFAULT_PHOTO_EDIT, createBlurStroke } from '../model/photo-edit.defaults';
import type { PhotoEdit, RelativeRect } from '../model/photo-edit.types';
import { DEFAULT_SERIES_COPY, copySeriesSettings } from './copy-settings';
import {
  cropFormatPhotoEdit,
  currentCropFormat,
  flipPhotoEdit,
  isGeometryEdited,
  isPhotoEdited,
  photoEditEquals,
  rotatePhotoEdit,
  straightenPhotoEdit,
} from './edit-operations';

const SOURCE = { width: 4000, height: 3000 };

const rect = (x: number, y: number, width: number, height: number): RelativeRect => ({
  x,
  y,
  width,
  height,
});

function expectRect(value: RelativeRect | null, expected: RelativeRect): void {
  expect(value).not.toBeNull();
  const crop = value as RelativeRect;
  expect(crop.x).toBeCloseTo(expected.x, 6);
  expect(crop.y).toBeCloseTo(expected.y, 6);
  expect(crop.width).toBeCloseTo(expected.width, 6);
  expect(crop.height).toBeCloseTo(expected.height, 6);
}

describe('photoEditEquals / isPhotoEdited', () => {
  it('снимок без правок — исходный', () => {
    expect(isPhotoEdited(DEFAULT_PHOTO_EDIT)).toBe(false);
    expect(photoEditEquals(DEFAULT_PHOTO_EDIT, { ...DEFAULT_PHOTO_EDIT })).toBe(true);
  });

  it('любая правка делает снимок обработанным', () => {
    expect(isPhotoEdited({ ...DEFAULT_PHOTO_EDIT, rotation: 180 })).toBe(true);
    expect(isPhotoEdited({ ...DEFAULT_PHOTO_EDIT, flipX: true })).toBe(true);
    expect(isPhotoEdited({ ...DEFAULT_PHOTO_EDIT, straighten: 1.5 })).toBe(true);
    expect(isPhotoEdited({ ...DEFAULT_PHOTO_EDIT, crop: rect(0, 0, 0.5, 1) })).toBe(true);
    expect(isPhotoEdited({ ...DEFAULT_PHOTO_EDIT, sharpen: 10 })).toBe(true);
    expect(isPhotoEdited({ ...DEFAULT_PHOTO_EDIT, vignette: 20 })).toBe(true);
    expect(
      isPhotoEdited({ ...DEFAULT_PHOTO_EDIT, tone: { ...DEFAULT_PHOTO_EDIT.tone, auto: true } })
    ).toBe(true);
    expect(
      isPhotoEdited({
        ...DEFAULT_PHOTO_EDIT,
        blurs: [createBlurStroke({ x: 0.5, y: 0.5 }, 0.1)],
      })
    ).toBe(true);
  });

  it('кадр меняли только поворотом, отражением, выравниванием или обрезкой', () => {
    expect(isGeometryEdited(DEFAULT_PHOTO_EDIT)).toBe(false);
    expect(isGeometryEdited({ ...DEFAULT_PHOTO_EDIT, rotation: 180 })).toBe(true);
    expect(isGeometryEdited({ ...DEFAULT_PHOTO_EDIT, flipY: true })).toBe(true);
    expect(isGeometryEdited({ ...DEFAULT_PHOTO_EDIT, straighten: 0.1 })).toBe(true);
    expect(isGeometryEdited({ ...DEFAULT_PHOTO_EDIT, crop: rect(0, 0, 0.5, 1) })).toBe(true);
    expect(isGeometryEdited({ ...DEFAULT_PHOTO_EDIT, sharpen: 10 })).toBe(false);
    expect(isGeometryEdited({ ...DEFAULT_PHOTO_EDIT, vignette: 20 })).toBe(false);
    expect(
      isGeometryEdited({ ...DEFAULT_PHOTO_EDIT, tone: { ...DEFAULT_PHOTO_EDIT.tone, auto: true } })
    ).toBe(false);
  });

  it('отмененные правки снова дают исходный снимок', () => {
    let turned: PhotoEdit = DEFAULT_PHOTO_EDIT;
    for (let i = 0; i < 4; i += 1) turned = rotatePhotoEdit(turned, SOURCE, 1);
    expect(isPhotoEdited(turned)).toBe(false);
    expect(isPhotoEdited(flipPhotoEdit(flipPhotoEdit(DEFAULT_PHOTO_EDIT, 'x'), 'x'))).toBe(false);
  });
});

describe('rotatePhotoEdit', () => {
  const edit: PhotoEdit = {
    ...DEFAULT_PHOTO_EDIT,
    crop: rect(0.1, 0.2, 0.3, 0.4),
    blurs: [{ id: 'a', points: [{ x: 0.25, y: 0.75 }], size: 0.12 }],
  };

  it('по часовой: кадр и мазки переходят на то же место повернутого снимка', () => {
    const turned = rotatePhotoEdit(edit, SOURCE, 1);
    expect(turned.rotation).toBe(90);
    expectRect(turned.crop, rect(0.4, 0.1, 0.4, 0.3));
    expect(turned.blurs[0].points[0]).toEqual({ x: 0.25, y: 0.25 });
    // кисть — доля ширины: 480 px от 4000 — это 0.16 от новой ширины 3000
    expect(turned.blurs[0].size).toBeCloseTo(0.16, 9);
  });

  it('против часовой', () => {
    expectRect(rotatePhotoEdit(edit, SOURCE, -1).crop, rect(0.2, 0.6, 0.4, 0.3));
    expect(rotatePhotoEdit(edit, SOURCE, -1).rotation).toBe(270);
  });

  it('четыре поворота подряд возвращают кадр, мазки и кисть на место', () => {
    let turned = edit;
    for (let i = 0; i < 4; i += 1) turned = rotatePhotoEdit(turned, SOURCE, 1);
    expect(photoEditEquals(turned, edit)).toBe(true);
  });
});

describe('flipPhotoEdit', () => {
  const edit: PhotoEdit = {
    ...DEFAULT_PHOTO_EDIT,
    straighten: 5,
    crop: rect(0.1, 0.2, 0.3, 0.4),
    blurs: [{ id: 'a', points: [{ x: 0.25, y: 0.75 }], size: 0.1 }],
  };

  it('горизонтальное отражение: кадр и мазки зеркальны, наклон меняет знак', () => {
    const flipped = flipPhotoEdit(edit, 'x');
    expect(flipped.flipX).toBe(true);
    expect(flipped.flipY).toBe(false);
    expect(flipped.straighten).toBe(-5);
    expectRect(flipped.crop, rect(0.6, 0.2, 0.3, 0.4));
    expect(flipped.blurs[0].points[0]).toEqual({ x: 0.75, y: 0.75 });
    expect(flipped.blurs[0].size).toBe(0.1);
  });

  it('вертикальное отражение меняет только вертикальные координаты', () => {
    const flipped = flipPhotoEdit(edit, 'y');
    expect(flipped.flipX).toBe(false);
    expect(flipped.flipY).toBe(true);
    expectRect(flipped.crop, rect(0.1, 0.4, 0.3, 0.4));
    expect(flipped.blurs[0].points[0]).toEqual({ x: 0.25, y: 0.25 });
  });

  it('двойное отражение — исходное состояние', () => {
    expect(photoEditEquals(flipPhotoEdit(flipPhotoEdit(edit, 'y'), 'y'), edit)).toBe(true);
  });
});

describe('straightenPhotoEdit', () => {
  it('наклон ограничен ±15° и округляется до 0.1°', () => {
    expect(straightenPhotoEdit(DEFAULT_PHOTO_EDIT, SOURCE, 40).straighten).toBe(15);
    expect(straightenPhotoEdit(DEFAULT_PHOTO_EDIT, SOURCE, -40).straighten).toBe(-15);
    expect(straightenPhotoEdit(DEFAULT_PHOTO_EDIT, SOURCE, 7.26).straighten).toBe(7.3);
  });

  it('у вытянутого снимка предел наклона меньше', () => {
    const narrow = { width: 1000, height: 5000 };
    const limit = straightenPhotoEdit(DEFAULT_PHOTO_EDIT, narrow, 15).straighten;
    expect(limit).toBeGreaterThan(11);
    expect(limit).toBeLessThan(12);
  });

  it('тот же наклон возвращает прежнее состояние', () => {
    expect(straightenPhotoEdit(DEFAULT_PHOTO_EDIT, SOURCE, 0)).toBe(DEFAULT_PHOTO_EDIT);
  });

  it('без ручного кадра автокадр пересчитывается сам', () => {
    expect(straightenPhotoEdit(DEFAULT_PHOTO_EDIT, SOURCE, 10).crop).toBeNull();
  });

  it('ручной кадр сохраняет пропорции и целиком помещается в новый автокадр', () => {
    const cropped: PhotoEdit = { ...DEFAULT_PHOTO_EDIT, crop: rect(0.2, 0.2, 0.6, 0.4) };
    // 2400 × 1200 px — пропорции 2:1
    const edit = straightenPhotoEdit(cropped, SOURCE, 8);
    const rad = (8 * Math.PI) / 180;
    const outerWidth = 4000 * Math.cos(rad) + 3000 * Math.sin(rad);
    const outerHeight = 4000 * Math.sin(rad) + 3000 * Math.cos(rad);
    const crop = edit.crop as RelativeRect;
    expect(crop).not.toBeNull();
    expect((crop.width * outerWidth) / (crop.height * outerHeight)).toBeCloseTo(2, 6);
    expect(crop.x).toBeGreaterThanOrEqual(0);
    expect(crop.y).toBeGreaterThanOrEqual(0);
    expect(crop.x + crop.width).toBeLessThanOrEqual(1);
    expect(crop.y + crop.height).toBeLessThanOrEqual(1);
    // кадр уже, чем автокадр: с узких сторон остаётся поле
    expect(crop.height).toBeLessThan(0.72);
  });
});

describe('cropFormatPhotoEdit', () => {
  it('квадрат — крупнейший кадр 1:1 по центру', () => {
    const edit = cropFormatPhotoEdit(DEFAULT_PHOTO_EDIT, SOURCE, 'square', null);
    expectRect(edit.crop, rect(0.125, 0, 0.75, 1));
    expect(currentCropFormat(edit, SOURCE, null)).toBe('square');
  });

  it('исходный формат снимает кадрирование', () => {
    const cropped: PhotoEdit = { ...DEFAULT_PHOTO_EDIT, crop: rect(0.1, 0.1, 0.5, 0.5) };
    const edit = cropFormatPhotoEdit(cropped, SOURCE, 'original', null);
    expect(edit.crop).toBeNull();
    expect(currentCropFormat(edit, SOURCE, null)).toBe('original');
  });

  it('свободный формат оставляет кадр как есть', () => {
    const cropped: PhotoEdit = { ...DEFAULT_PHOTO_EDIT, crop: rect(0.12, 0.1, 0.45, 0.31) };
    expect(cropFormatPhotoEdit(cropped, SOURCE, 'free', 0.75)).toBe(cropped);
    expect(currentCropFormat(cropped, SOURCE, null)).toBe('free');
  });

  it('знакомые пропорции узнаются у кадра, заданного вручную', () => {
    // 2000 × 1500 px — это 4:3
    const cropped: PhotoEdit = { ...DEFAULT_PHOTO_EDIT, crop: rect(0.1, 0.1, 0.5, 0.5) };
    expect(currentCropFormat(cropped, SOURCE, null)).toBe('4:3');
  });

  it('формат шаблона без выбранной рамки ничего не меняет', () => {
    expect(cropFormatPhotoEdit(DEFAULT_PHOTO_EDIT, SOURCE, 'template', null)).toBe(
      DEFAULT_PHOTO_EDIT
    );
  });

  it('формат шаблона — пропорции места под фото в рамке', () => {
    const edit = cropFormatPhotoEdit(DEFAULT_PHOTO_EDIT, SOURCE, 'template', 0.75);
    expectRect(edit.crop, rect(0.21875, 0, 0.5625, 1));
    expect(currentCropFormat(edit, SOURCE, 0.75)).toBe('template');
  });

  it('новый формат строится вокруг центра текущего кадра', () => {
    // центр кадра — 60% ширины и 50% высоты
    const cropped: PhotoEdit = { ...DEFAULT_PHOTO_EDIT, crop: rect(0.4, 0.3, 0.4, 0.4) };
    const edit = cropFormatPhotoEdit(cropped, SOURCE, 'square', null);
    expectRect(edit.crop, rect(0.225, 0, 0.75, 1));
  });

  it('заданный кадр без знакомых пропорций — свободный', () => {
    const cropped: PhotoEdit = { ...DEFAULT_PHOTO_EDIT, crop: rect(0, 0, 0.5, 0.35) };
    expect(currentCropFormat(cropped, SOURCE, null)).toBe('free');
  });

  it('формат узнаётся у вертикального снимка', () => {
    const edit = cropFormatPhotoEdit(DEFAULT_PHOTO_EDIT, SOURCE, '9:16', null);
    expect(currentCropFormat(edit, SOURCE, null)).toBe('9:16');
  });
});

describe('copySeriesSettings', () => {
  const source: PhotoEdit = {
    ...DEFAULT_PHOTO_EDIT,
    rotation: 90,
    straighten: 6,
    crop: rect(0.25, 0.25, 0.5, 0.5),
    tone: { ...DEFAULT_PHOTO_EDIT.tone, exposure: 30, auto: true },
    sharpen: 40,
    vignette: 25,
    overlays: [
      {
        id: 't1',
        type: 'text',
        text: 'ПСК',
        fontFamily: 'Montserrat',
        fontWeight: 600,
        italic: false,
        size: 0.05,
        color: '#ffffff',
        shadow: 0.5,
        x: 0.05,
        y: 0.9,
        opacity: 0.9,
      },
    ],
    blurs: [{ id: 'b1', points: [{ x: 0.5, y: 0.5 }], size: 0.1 }],
  };
  const target: PhotoEdit = {
    ...DEFAULT_PHOTO_EDIT,
    rotation: 180,
    crop: rect(0, 0, 0.5, 1),
    tone: { ...DEFAULT_PHOTO_EDIT.tone, contrast: -10 },
    sharpen: 10,
    blurs: [{ id: 'b2', points: [{ x: 0.1, y: 0.1 }], size: 0.05 }],
  };
  // снимок-образец горизонтальный, получатель — вертикальный
  const sizes = { target: { width: 3000, height: 4000 }, source: SOURCE };

  it('по умолчанию переносятся тон и эффекты', () => {
    expect(DEFAULT_SERIES_COPY).toEqual({ tone: true, crop: false, overlays: false });
  });

  it('тон, резкость и виньетка переносятся, а кадр, надписи, размытие и геометрия — нет', () => {
    const result = copySeriesSettings(target, source, DEFAULT_SERIES_COPY, sizes);
    expect(result.tone).toEqual(source.tone);
    expect(result.sharpen).toBe(40);
    expect(result.vignette).toBe(25);
    expect(result.rotation).toBe(180);
    expect(result.straighten).toBe(0);
    expect(result.blurs).toBe(target.blurs);
    expect(result.overlays).toBe(target.overlays);
    expect(result.crop).toBe(target.crop);
  });

  it('формат кадра переносится пропорциями и вписывается в снимок другой ориентации', () => {
    const result = copySeriesSettings(
      target,
      source,
      { tone: false, crop: true, overlays: false },
      sizes
    );
    // образец повёрнут на 90° и выровнен: его кадр 1701 × 2146 px — вертикальный
    const rad = (6 * Math.PI) / 180;
    const sourceAspect =
      (3000 * Math.cos(rad) + 4000 * Math.sin(rad)) / (3000 * Math.sin(rad) + 4000 * Math.cos(rad));
    const crop = result.crop as RelativeRect;
    expect((crop.width * 3000) / (crop.height * 4000)).toBeCloseTo(sourceAspect, 6);
    // на горизонтальном снимке такой кадр ограничен по ширине
    expect(crop.width).toBeCloseTo(1, 6);
    expect(result.tone).toBe(target.tone);
    expect(result.sharpen).toBe(target.sharpen);
  });

  it('если у образца нет кадра, кадр снимается и на остальных', () => {
    const result = copySeriesSettings(
      target,
      { ...source, crop: null },
      { tone: false, crop: true, overlays: false },
      sizes
    );
    expect(result.crop).toBeNull();
  });

  it('надписи и логотипы переносятся целиком', () => {
    const result = copySeriesSettings(
      target,
      source,
      { tone: false, crop: false, overlays: true },
      sizes
    );
    expect(result.overlays).toBe(source.overlays);
    expect(result.crop).toBe(target.crop);
    expect(result.tone).toBe(target.tone);
  });

  it('ничего не выбрано — состояние то же самое', () => {
    expect(
      copySeriesSettings(target, source, { tone: false, crop: false, overlays: false }, sizes)
    ).toBe(target);
  });
});
