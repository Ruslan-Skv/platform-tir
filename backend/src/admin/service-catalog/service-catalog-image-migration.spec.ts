import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import sharp from 'sharp';

// Скрипт переноса — CommonJS, чтобы запускаться в проде без ts-node; его чистые функции проверяем отсюда.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const migration = require('../../../prisma/migrate-service-catalog-images-to-uploads.cjs') as {
  URL_PREFIX: string;
  parseImageDataUrl(value: unknown): { mime: string; buffer: Buffer } | null;
  detectExt(buffer: Buffer): string | null;
  collectSlots(categories: object[], blocks: object[]): Slot[];
  buildPlan(slots: Slot[]): { images: Image[]; skipped: Skipped[] };
  writeImages(images: Image[], uploadsDir: string): void;
  replaceStepBackgrounds(steps: object[], stepImages: Image[]): object[];
};

type RecordRef = { type: 'category' | 'block'; id: string; [key: string]: unknown };
type Slot = { record: RecordRef; field: string; index?: number; value: unknown };
type Image = Slot & { mime: string; buffer: Buffer; ext: string; url?: string };
type Skipped = { where: string; field: string; reason: string };

const IMAGE_WIDTH = 24;

const makeImage = () =>
  sharp({ create: { width: IMAGE_WIDTH, height: 16, channels: 3, background: '#3366ff' } });

const dataUrl = (mime: string, buffer: Buffer) =>
  `data:${mime};base64,${buffer.toString('base64')}`;

type DataUrls = { jpeg: string; png: string; webp: string; gif: string; svg: string };

/** Каталог и блок такими, как их отдаёт Prisma: с URL, пустыми полями и data URL вперемешку. */
function fixture(dataUrls: DataUrls) {
  const categories = [
    {
      id: 'c1',
      name: 'Стены',
      slug: 'steny',
      image: dataUrls.jpeg,
      cardBackgroundImage: '/uploads/service-catalog/old.jpg',
    },
    {
      id: 'c2',
      name: 'Потолки',
      slug: 'potolki',
      image: null,
      cardBackgroundImage: dataUrls.webp,
    },
  ];
  const blocks = [
    {
      id: 'main',
      title: 'Ремонт квартир',
      heroImageUrl: dataUrls.png,
      ctaBackgroundImage: 'data:image/png;base64,@@@',
      steps: [
        { title: 'Заявка', backgroundImage: dataUrls.gif },
        { title: 'Замер', description: 'Уточняем задачу' },
        'не объект',
        { title: 'Договор', backgroundImage: dataUrls.svg },
        { title: 'Выполнение', backgroundImage: 'https://example.com/bg.jpg' },
      ],
    },
  ];
  return { categories, blocks };
}

describe('migrate-service-catalog-images-to-uploads', () => {
  let dataUrls: DataUrls;

  beforeAll(async () => {
    const svg = Buffer.from('<svg onload="alert(1)"/>');
    dataUrls = {
      png: dataUrl('image/png', await makeImage().png().toBuffer()),
      jpeg: dataUrl('image/jpeg', await makeImage().jpeg().toBuffer()),
      webp: dataUrl('image/webp', await makeImage().webp().toBuffer()),
      gif: dataUrl('image/gif', await makeImage().gif().toBuffer()),
      svg: dataUrl('image/svg+xml', svg),
    };
  });

  describe('parseImageDataUrl', () => {
    it('возвращает null для всего, что не data URL', () => {
      expect(migration.parseImageDataUrl('/uploads/service-catalog/a.jpg')).toBeNull();
      expect(migration.parseImageDataUrl('https://example.com/a.jpg')).toBeNull();
      expect(migration.parseImageDataUrl('')).toBeNull();
      expect(migration.parseImageDataUrl(null)).toBeNull();
      expect(migration.parseImageDataUrl(undefined)).toBeNull();
    });

    it('раскодирует base64 без потерь и приводит MIME к нижнему регистру', () => {
      const source = Buffer.from(dataUrls.webp.split(',')[1], 'base64');

      const parsed = migration.parseImageDataUrl(dataUrls.webp.replace('image/webp', 'IMAGE/WEBP'));

      expect(parsed).toEqual({ mime: 'image/webp', buffer: source });
    });

    it('бросает ошибку для data URL не в base64', () => {
      expect(() => migration.parseImageDataUrl('data:image/svg+xml,%3Csvg%3E')).toThrow(
        'не в base64',
      );
    });

    it('бросает ошибку для повреждённого base64', () => {
      expect(() => migration.parseImageDataUrl('data:image/png;base64,@@@')).toThrow('повреждён');
    });
  });

  describe('detectExt', () => {
    it('узнаёт формат по содержимому файла', async () => {
      const formats = ['jpeg', 'png', 'webp', 'gif'] as const;
      const buffers = await Promise.all(
        formats.map((format) => makeImage().toFormat(format).toBuffer()),
      );

      expect(buffers.map((buffer) => migration.detectExt(buffer))).toEqual([
        '.jpg',
        '.png',
        '.webp',
        '.gif',
      ]);
    });

    it('не узнаёт форматы вне списка и пустое содержимое', () => {
      expect(migration.detectExt(Buffer.from('<svg/>'))).toBeNull();
      expect(migration.detectExt(Buffer.alloc(0))).toBeNull();
    });
  });

  describe('collectSlots + buildPlan', () => {
    it('находит все data URL и не трогает URL, пустые поля и шаги-не-объекты', () => {
      const { categories, blocks } = fixture(dataUrls);

      const { images, skipped } = migration.buildPlan(migration.collectSlots(categories, blocks));

      expect(
        images.map((image) => [image.record.type, image.record.id, image.field, image.ext]),
      ).toEqual([
        ['category', 'c1', 'image', '.jpg'],
        ['category', 'c2', 'cardBackgroundImage', '.webp'],
        ['block', 'main', 'heroImageUrl', '.png'],
        ['block', 'main', 'steps', '.gif'],
      ]);
      expect(images[3].index).toBe(0);
      expect(skipped).toEqual([
        { where: 'блок «Ремонт квартир»', field: 'ctaBackgroundImage', reason: 'base64 повреждён' },
        {
          where: 'блок «Ремонт квартир»',
          field: 'steps[3].backgroundImage',
          reason: 'формат не поддерживается (image/svg+xml)',
        },
      ]);
    });
  });

  describe('replaceStepBackgrounds', () => {
    it('заменяет фон только у указанных этапов и сохраняет остальные поля', () => {
      const steps = [
        { title: 'Заявка', backgroundImage: 'data:image/gif;base64,R0lG' },
        { title: 'Замер', description: 'Текст' },
        { title: 'Договор', backgroundImage: null },
      ];
      const stepImages = [
        { index: 0, url: '/uploads/service-catalog/0.gif' },
        { index: 2, url: '/uploads/service-catalog/2.gif' },
      ] as Image[];

      const next = migration.replaceStepBackgrounds(steps, stepImages);

      expect(next).toEqual([
        { title: 'Заявка', backgroundImage: '/uploads/service-catalog/0.gif' },
        { title: 'Замер', description: 'Текст' },
        { title: 'Договор', backgroundImage: '/uploads/service-catalog/2.gif' },
      ]);
      expect(steps[0].backgroundImage).toBe('data:image/gif;base64,R0lG');
    });
  });

  describe('writeImages', () => {
    let tmpDir: string;
    let images: Image[];

    // после writeImages url проставлен у каждой картинки
    const savedPath = (url: string) => path.join(tmpDir, url.slice(migration.URL_PREFIX.length));

    beforeEach(() => {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'service-catalog-migration-'));
      const { categories, blocks } = fixture(dataUrls);
      // в двух полях одна и та же картинка
      categories[1].cardBackgroundImage = dataUrls.jpeg;
      images = migration.buildPlan(migration.collectSlots(categories, blocks)).images;
    });

    afterEach(() => {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    it('пишет файлы байт-в-байт, одинаковым картинкам даёт один общий файл', async () => {
      migration.writeImages(images, tmpDir);

      const files = fs.readdirSync(tmpDir);
      expect(files).toHaveLength(3);
      for (const file of files) {
        expect(file).toMatch(/^service-catalog-migrated-\d+-\d+-[0-9a-f]{8}\.(jpg|png|gif)$/);
      }

      const urls = images.map((image) => image.url as string);
      expect(urls.every((url) => url.startsWith(migration.URL_PREFIX))).toBe(true);
      // c1.image и c2.cardBackgroundImage — одна картинка
      expect(urls[1]).toBe(urls[0]);

      // записанные файлы — те же байты, что были в data URL, и остаются валидными картинками
      for (const image of images) {
        const saved = fs.readFileSync(savedPath(image.url as string));
        expect(saved.equals(image.buffer)).toBe(true);
        const metadata = await sharp(saved).metadata();
        expect(metadata.width).toBe(IMAGE_WIDTH);
      }
    });

    it('повторная запись не затирает уже записанные файлы', () => {
      migration.writeImages(images, tmpDir);
      const firstRunUrls = images.map((image) => image.url as string);

      migration.writeImages(images, tmpDir);

      for (const url of firstRunUrls) {
        expect(fs.existsSync(savedPath(url))).toBe(true);
      }
      expect(fs.readdirSync(tmpDir)).toHaveLength(6);
    });
  });
});
