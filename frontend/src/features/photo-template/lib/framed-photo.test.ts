import { hasPortraitFramedPhoto, isPortraitFraming } from './framed-photo';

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
