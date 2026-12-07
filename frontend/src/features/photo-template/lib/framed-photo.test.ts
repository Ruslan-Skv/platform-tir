import {
  framedTileShape,
  hasPortraitFramedPhoto,
  isPortraitFraming,
  projectTileShape,
} from './framed-photo';

describe('hasPortraitFramedPhoto', () => {
  it('вертикальная рамка 3:4 — вертикальная плитка', () => {
    expect(
      isPortraitFraming({
        fit: 'cover',
        zoom: 1,
        offsetX: 0.5,
        offsetY: 0.5,
        width: 3024,
        height: 4032,
      })
    ).toBe(true);
  });

  it('горизонтальный кадр и мусор — нет', () => {
    expect(
      isPortraitFraming({
        fit: 'cover',
        zoom: 1,
        offsetX: 0.5,
        offsetY: 0.5,
        width: 4032,
        height: 3024,
      })
    ).toBe(false);
    expect(
      isPortraitFraming({ fit: 'cover', zoom: 1, offsetX: 0.5, offsetY: 0.5, width: 0, height: 0 })
    ).toBe(false);
    expect(isPortraitFraming(null)).toBe(false);
    expect(isPortraitFraming(undefined)).toBe(false);
  });

  it('у объекта достаточно одного фото в вертикальной рамке', () => {
    const portrait = {
      framing: {
        fit: 'cover' as const,
        zoom: 1,
        offsetX: 0.5,
        offsetY: 0.5,
        width: 3024,
        height: 4032,
      },
    };

    expect(hasPortraitFramedPhoto([{ imageUrl: '/a.jpg' }, portrait])).toBe(true);
    expect(hasPortraitFramedPhoto([{ imageUrl: '/a.jpg', framing: null }])).toBe(false);
    expect(hasPortraitFramedPhoto([])).toBe(false);
  });
});

describe('framedTileShape / projectTileShape', () => {
  const frame = (width: number, height: number) => ({
    fit: 'cover' as const,
    zoom: 1,
    offsetX: 0.5,
    offsetY: 0.5,
    width,
    height,
  });

  it('узнаёт форму по пропорции готового кадра', () => {
    expect(framedTileShape(frame(3024, 4032))).toBe('portrait');
    expect(framedTileShape(frame(2480, 3508))).toBe('portrait');
    expect(framedTileShape(frame(3024, 3024))).toBe('square');
    expect(framedTileShape(frame(4032, 3024))).toBe('landscape');
    expect(framedTileShape(frame(2160, 3840))).toBe('tall');
  });

  it('без рамки формы нет', () => {
    expect(framedTileShape(null)).toBeNull();
    expect(framedTileShape(undefined)).toBeNull();
    expect(framedTileShape(frame(0, 100))).toBeNull();
  });

  it('форму объекту задаёт первое фото в рамке, а не первое попавшееся', () => {
    const plain = { imageUrl: '/a.jpg' };
    const story = { imageUrl: '/b.jpg', framing: frame(2160, 3840) };
    const portrait = { imageUrl: '/c.jpg', framing: frame(3024, 4032) };

    expect(projectTileShape([plain, story, portrait])).toBe('tall');
    expect(projectTileShape([plain])).toBeNull();
    expect(projectTileShape([])).toBeNull();
  });
});
