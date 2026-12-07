import { picturePixelAt } from './sample-color';

const image = { width: 200, height: 100 };

describe('picturePixelAt', () => {
  it('при «заполнить» масштаб — по большей стороне, центр слоя — центр картинки', () => {
    const layer = { x: 0, y: 0, width: 400, height: 400, fit: 'cover' as const };
    expect(picturePixelAt(layer, image, { x: 200, y: 200 })).toEqual({ x: 100, y: 50 });
    // картинка растянута до 800×400: по горизонтали видна её середина, по вертикали — вся
    expect(picturePixelAt(layer, image, { x: 0, y: 200 })).toEqual({ x: 50, y: 50 });
    expect(picturePixelAt(layer, image, { x: 399, y: 200 })).toEqual({ x: 149, y: 50 });
    // за краем слоя — вне картинки
    expect(picturePixelAt(layer, image, { x: 500, y: 200 })).toBeNull();
  });

  it('при «вписать» поля слоя остаются вне картинки', () => {
    const layer = { x: 100, y: 50, width: 400, height: 400, fit: 'contain' as const };
    // картинка 400×200 стоит по центру: по вертикали от 150 до 350
    expect(picturePixelAt(layer, image, { x: 300, y: 250 })).toEqual({ x: 100, y: 50 });
    expect(picturePixelAt(layer, image, { x: 300, y: 100 })).toBeNull();
    expect(picturePixelAt(layer, image, { x: 300, y: 360 })).toBeNull();
  });

  it('углы и границы картинки считаются точно', () => {
    const layer = { x: 10, y: 20, width: 200, height: 100, fit: 'contain' as const };
    expect(picturePixelAt(layer, image, { x: 10, y: 20 })).toEqual({ x: 0, y: 0 });
    expect(picturePixelAt(layer, image, { x: 209, y: 119 })).toEqual({ x: 199, y: 99 });
    expect(picturePixelAt(layer, image, { x: 210, y: 120 })).toBeNull();
  });

  it('битый размер картинки даёт null', () => {
    const layer = { x: 0, y: 0, width: 200, height: 100, fit: 'contain' as const };
    expect(picturePixelAt(layer, { width: 0, height: 100 }, { x: 10, y: 10 })).toBeNull();
  });
});
