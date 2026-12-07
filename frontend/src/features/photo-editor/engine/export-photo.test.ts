import JSZip from 'jszip';

import {
  DEFAULT_EXPORT,
  EXPORT_FORMATS,
  EXPORT_SIZES,
  exportFileName,
  exportFormatInfo,
  exportSize,
  fileBaseName,
  uniqueFileNames,
} from './export-photo';
import { zipEntries } from './zip-photos';

describe('exportSize', () => {
  it('уменьшает по длинной стороне, сохраняя пропорции', () => {
    expect(exportSize({ width: 6000, height: 4000 }, 1920)).toEqual({ width: 1920, height: 1280 });
    expect(exportSize({ width: 4000, height: 6000 }, 1920)).toEqual({ width: 1280, height: 1920 });
  });

  it('исходный размер — без изменений', () => {
    expect(exportSize({ width: 4032, height: 3024 }, null)).toEqual({ width: 4032, height: 3024 });
  });

  it('снимок меньше заданного не увеличивается', () => {
    expect(exportSize({ width: 800, height: 600 }, 2560)).toEqual({ width: 800, height: 600 });
  });
});

describe('fileBaseName', () => {
  it('убирает папку и расширение', () => {
    expect(fileBaseName('IMG_1234.JPG')).toBe('IMG_1234');
    expect(fileBaseName('C:\\photos\\ремонт кухни.jpeg')).toBe('ремонт кухни');
  });

  it('заменяет символы, запрещённые в имени файла Windows', () => {
    expect(fileBaseName('объект: "ПСК" / 2024?')).toBe('объект ПСК 2024');
  });

  it('без имени получает запасное', () => {
    expect(fileBaseName('')).toBe('photo');
    expect(fileBaseName('.jpg')).toBe('photo');
    expect(fileBaseName('   ')).toBe('photo');
  });

  it('обрезает слишком длинное имя и не оставляет точку в конце', () => {
    const base = fileBaseName(`${'а'.repeat(100)}.jpg... `);
    expect(base.length).toBeLessThanOrEqual(80);
    expect(base.endsWith('.')).toBe(false);
  });
});

describe('exportFileName', () => {
  it('имя снимка + суффикс + расширение формата', () => {
    expect(exportFileName('IMG_1234', 'jpeg', 'обработано')).toBe('IMG_1234-обработано.jpg');
    expect(exportFileName('IMG_1234', 'png')).toBe('IMG_1234.png');
    expect(exportFileName('IMG_1234', 'webp', 'site')).toBe('IMG_1234-site.webp');
  });

  it('суффикс чистится так же, как имя', () => {
    expect(exportFileName('Кухня', 'jpeg', ' / ПСК: ')).toBe('Кухня-ПСК.jpg');
  });

  it('неизвестный формат fallback на JPEG', () => {
    expect(exportFormatInfo('jpeg' as never)).toEqual(EXPORT_FORMATS[0]);
    expect(EXPORT_FORMATS.map((format) => format.id)).toEqual(['jpeg', 'png', 'webp']);
    expect(EXPORT_SIZES[0].value).toBeNull();
    expect(DEFAULT_EXPORT.maxSide).toBeNull();
  });
});

describe('uniqueFileNames', () => {
  it('разные имена не меняются', () => {
    expect(uniqueFileNames(['a.jpg', 'b.jpg'])).toEqual(['a.jpg', 'b.jpg']);
  });

  it('повторы получают номер по порядку', () => {
    expect(uniqueFileNames(['кухня.jpg', 'кухня.jpg', 'кухня.jpg', 'санузел.jpg'])).toEqual([
      'кухня.jpg',
      'кухня (2).jpg',
      'кухня (3).jpg',
      'санузел.jpg',
    ]);
  });

  it('совпадение не зависит от регистра', () => {
    expect(uniqueFileNames(['Photo.jpg', 'photo.JPG'])).toEqual(['Photo.jpg', 'photo (2).JPG']);
  });

  it('номер не сталкивается с уже существующим именем', () => {
    expect(uniqueFileNames(['a.jpg', 'a.jpg', 'a (2).jpg'])).toEqual([
      'a.jpg',
      'a (3).jpg',
      'a (2).jpg',
    ]);
  });
});

describe('zipEntries', () => {
  it('складывает файлы серии в один архив с теми же именами и содержимым', async () => {
    const first = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' });
    const second = new Blob([new Uint8Array([9, 8])], { type: 'image/png' });
    const archive = await zipEntries([
      { name: 'кухня.jpg', blob: first },
      { name: 'санузел.png', blob: second },
    ]);
    const zip = await JSZip.loadAsync(archive);
    expect(Object.keys(zip.files).sort()).toEqual(['кухня.jpg', 'санузел.png']);
    expect(Array.from(await zip.file('кухня.jpg')!.async('uint8array'))).toEqual([1, 2, 3]);
    expect(Array.from(await zip.file('санузел.png')!.async('uint8array'))).toEqual([9, 8]);
  });
});
