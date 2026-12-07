import {
  DEFAULT_TEXT_FAMILY,
  OVERLAY_MARGIN,
  TEXT_LINE_HEIGHT,
} from '../model/photo-edit.defaults';
import type { LogoOverlay, TextOverlay } from '../model/photo-edit.types';
import { photoInputError } from './load-photo';
import { alignOverlay, overlayBox, textFont, textHeight, textLines, textWidth } from './overlays';

const text = (patch: Partial<TextOverlay> = {}): TextOverlay => ({
  id: 't1',
  type: 'text',
  text: 'ПСК\nПобеда',
  fontFamily: DEFAULT_TEXT_FAMILY,
  fontWeight: 600,
  italic: false,
  size: 0.05,
  color: '#ffffff',
  shadow: 0.6,
  x: 0.1,
  y: 0.8,
  opacity: 1,
  ...patch,
});

const logo = (patch: Partial<LogoOverlay> = {}): LogoOverlay => ({
  id: 'l1',
  type: 'logo',
  src: 'data:image/png;base64,AAAA',
  aspect: 2,
  x: 0.5,
  y: 0.5,
  width: 0.2,
  opacity: 1,
  ...patch,
});

// jsdom не умеет canvas: контекст для измерения текста недоступен, как на сервере
jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

describe('textLines / textFont / textHeight', () => {
  it('строки разделяются любым переводом строки', () => {
    expect(textLines(text())).toEqual(['ПСК', 'Победа']);
    expect(textLines(text({ text: 'а\r\nб\rв\nг' }))).toEqual(['а', 'б', 'в', 'г']);
    expect(textLines(text({ text: '' }))).toEqual(['']);
  });

  it('запись шрифта для canvas: курсив, насыщенность, размер и семейство в кавычках', () => {
    expect(textFont(text(), 2000)).toBe('600 100px "Montserrat"');
    expect(textFont(text({ italic: true, fontWeight: 400, size: 0.03 }), 1000)).toBe(
      'italic 400 30px "Montserrat"'
    );
  });

  it('высота — строки с межстрочным интервалом, в долях ширины кадра', () => {
    expect(textHeight(text(), 2000)).toBeCloseTo(2 * 0.05 * 2000 * TEXT_LINE_HEIGHT, 9);
    expect(textHeight(text({ text: 'одна' }), 1000)).toBeCloseTo(1000 * 0.05 * TEXT_LINE_HEIGHT, 9);
  });
});

describe('textWidth', () => {
  it('без canvas (сервер, тесты) ширина неизвестна — ноль, а не ошибка', () => {
    expect(textWidth(text(), 2000)).toBe(0);
  });

  it('пустая надпись не имеет ширины', () => {
    expect(textWidth(text({ text: '   ' }), 2000)).toBe(0);
  });
});

describe('overlayBox', () => {
  it('логотип: ширина — доля ширины кадра, высота — по пропорциям картинки', () => {
    expect(overlayBox(logo(), 2000, 1500)).toEqual({ x: 1000, y: 750, width: 400, height: 200 });
  });

  it('надпись стоит в своей точке кадра', () => {
    const box = overlayBox(text(), 2000, 1000);
    expect(box.x).toBe(200);
    expect(box.y).toBeCloseTo(800, 9);
    expect(box.height).toBeCloseTo(2000 * 0.05 * 2 * TEXT_LINE_HEIGHT, 9);
  });

  it('у логотипа без пропорций высота равна ширине', () => {
    const box = overlayBox(logo({ aspect: 0, width: 0.1 }), 1000, 1000);
    expect(box).toEqual({ x: 500, y: 500, width: 100, height: 100 });
  });
});

describe('alignOverlay', () => {
  const box = { width: 0.3, height: 0.1 };

  it('девять положений: края с отступом, центр — посередине', () => {
    expect(alignOverlay(text(), box, 'left', 'top')).toMatchObject({
      x: OVERLAY_MARGIN,
      y: OVERLAY_MARGIN,
    });
    expect(alignOverlay(text(), box, 'center', 'middle')).toMatchObject({ x: 0.35, y: 0.45 });
    expect(alignOverlay(text(), box, 'right', 'bottom')).toMatchObject({
      x: 1 - OVERLAY_MARGIN - 0.3,
      y: 1 - OVERLAY_MARGIN - 0.1,
    });
    expect(alignOverlay(text(), box, 'left', 'middle')).toMatchObject({
      x: OVERLAY_MARGIN,
      y: 0.45,
    });
  });

  it('возвращает новый объект, остальные поля надписи на месте', () => {
    const source = logo();
    const aligned = alignOverlay(source, box, 'right', 'top');
    expect(aligned).not.toBe(source);
    expect(aligned.src).toBe(source.src);
    expect(aligned.type).toBe('logo');
  });
});

describe('photoInputError', () => {
  it('объясняет, что HEIC браузер не открывает', () => {
    const file = { name: 'IMG_1.heic', type: 'image/heic' } as File;
    expect(photoInputError(new Error('x'), { file, name: file.name })).toBe(
      'IMG_1.heic: формат HEIC браузер не открывает — сохраните фото как JPEG и загрузите снова'
    );
  });

  it('перечисляет поддерживаемые форматы для остальных чужих типов', () => {
    const file = { name: 'scan.tiff', type: 'image/tiff' } as File;
    expect(photoInputError(null, { file, name: file.name })).toBe(
      'scan.tiff: поддерживаются JPEG, PNG, WebP и GIF'
    );
  });

  it('передаёт сообщение ошибки и не теряет безымянный файл', () => {
    expect(
      photoInputError(new Error('Не удалось загрузить изображение'), {
        url: '/a.jpg',
        name: 'a.jpg',
      })
    ).toBe('a.jpg: Не удалось загрузить изображение');
    expect(photoInputError('boom', { url: '/a.jpg', name: '' })).toBe(
      'Файл: не удалось прочитать файл'
    );
  });
});
