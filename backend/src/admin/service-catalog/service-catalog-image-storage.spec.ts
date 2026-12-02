import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import {
  buildServiceCatalogImageFilename,
  resolveServiceCatalogImageExt,
  saveServiceCatalogUpload,
} from './service-catalog-image-storage';

describe('service-catalog-image-storage', () => {
  describe('resolveServiceCatalogImageExt', () => {
    it('берёт расширение из имени файла и приводит к нижнему регистру', () => {
      expect(resolveServiceCatalogImageExt('photo.JPG')).toBe('.jpg');
      expect(resolveServiceCatalogImageExt('photo.JPEG')).toBe('.jpg');
      expect(resolveServiceCatalogImageExt('photo.webp')).toBe('.webp');
    });

    it('берёт расширение по MIME-типу, если в имени файла его нет', () => {
      expect(resolveServiceCatalogImageExt('blob', 'image/png')).toBe('.png');
      expect(resolveServiceCatalogImageExt('blob', 'image/gif')).toBe('.gif');
    });

    it('не принимает форматы вне списка (svg исполняет скрипты на том же origin)', () => {
      expect(resolveServiceCatalogImageExt('icon.svg', 'image/svg+xml')).toBeNull();
      expect(resolveServiceCatalogImageExt('photo.heic', 'image/heic')).toBeNull();
      expect(resolveServiceCatalogImageExt('photo.bmp')).toBeNull();
    });
  });

  describe('buildServiceCatalogImageFilename', () => {
    it('создаёт уникальные имена в одном формате', () => {
      const first = buildServiceCatalogImageFilename('.webp');
      const second = buildServiceCatalogImageFilename('.webp');
      expect(first).toMatch(/^service-catalog-\d+-[0-9a-f]{12}\.webp$/);
      expect(first).not.toBe(second);
    });
  });

  describe('saveServiceCatalogUpload', () => {
    let tmpDir: string;
    let cwdSpy: jest.SpyInstance;

    beforeEach(() => {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'service-catalog-upload-'));
      cwdSpy = jest.spyOn(process, 'cwd').mockReturnValue(tmpDir);
    });

    afterEach(() => {
      cwdSpy.mockRestore();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    it('переносит файл в uploads/service-catalog и возвращает относительный путь', async () => {
      const tempPath = path.join(tmpDir, 'temp-1.webp');
      fs.writeFileSync(tempPath, Buffer.from('RIFF-webp-content'));

      const imageUrl = await saveServiceCatalogUpload(tempPath, 'service-catalog-1.webp');

      expect(imageUrl).toBe('/uploads/service-catalog/service-catalog-1.webp');
      expect(fs.existsSync(tempPath)).toBe(false);
      const saved = path.join(tmpDir, 'uploads', 'service-catalog', 'service-catalog-1.webp');
      expect(fs.readFileSync(saved).toString()).toBe('RIFF-webp-content');
    });

    it('удаляет временный файл, если перенести не удалось', async () => {
      const tempPath = path.join(tmpDir, 'temp-2.jpg');
      fs.writeFileSync(tempPath, Buffer.from('jpg'));

      // каталог на месте файла: rename упадёт
      fs.mkdirSync(path.join(tmpDir, 'uploads', 'service-catalog', 'busy.jpg'), {
        recursive: true,
      });
      await expect(saveServiceCatalogUpload(tempPath, 'busy.jpg')).rejects.toThrow();
      expect(fs.existsSync(tempPath)).toBe(false);
    });
  });
});
