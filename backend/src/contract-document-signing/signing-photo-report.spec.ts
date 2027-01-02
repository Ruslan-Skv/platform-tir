import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import sharp from 'sharp';

import {
  detectImageType,
  normalizeSigningPhotoReport,
  persistSigningPhotoReport,
  safePhotoName,
  SIGNING_PHOTO_REPORT_LIMITS,
  signingStageAllowsPhotoReport,
  validateSigningPhotoFiles,
} from './signing-photo-report';

function multerFile(buffer: Buffer, originalname = 'photo.jpg'): Express.Multer.File {
  return {
    fieldname: 'photoReportFiles',
    originalname,
    encoding: '7bit',
    mimetype: 'image/jpeg',
    size: buffer.length,
    buffer,
  } as Express.Multer.File;
}

async function image(format: 'jpeg' | 'png' | 'webp', width = 40, height = 24): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: '#3c6ff0' } })
    .toFormat(format)
    .toBuffer();
}

describe('signing-photo-report', () => {
  describe('detectImageType', () => {
    it('распознаёт JPEG, PNG и WebP по содержимому', async () => {
      expect(detectImageType(await image('jpeg'))).toBe('jpeg');
      expect(detectImageType(await image('png'))).toBe('png');
      expect(detectImageType(await image('webp'))).toBe('webp');
    });

    it('не доверяет mimetype: PDF, текст и обрезанный файл — null', () => {
      expect(detectImageType(Buffer.from('%PDF-1.7 text'))).toBeNull();
      expect(detectImageType(Buffer.from('hello world, this is not an image'))).toBeNull();
      expect(detectImageType(Buffer.from([0xff, 0xd8]))).toBeNull();
      expect(detectImageType(Buffer.alloc(0))).toBeNull();
    });
  });

  describe('validateSigningPhotoFiles', () => {
    it('пропускает корректные снимки', async () => {
      const files = [multerFile(await image('jpeg')), multerFile(await image('png'))];
      expect(() => validateSigningPhotoFiles(files)).not.toThrow();
    });

    it('ограничивает число снимков', async () => {
      const photo = await image('jpeg');
      const files = Array.from({ length: SIGNING_PHOTO_REPORT_LIMITS.maxFiles + 1 }, () =>
        multerFile(photo),
      );
      expect(() => validateSigningPhotoFiles(files)).toThrow('не более 12 фотографий');
    });

    it('отклоняет пустой, oversized и не-изображение с именем файла в сообщении', async () => {
      expect(() => validateSigningPhotoFiles([multerFile(Buffer.alloc(0), 'empty.jpg')])).toThrow(
        '«empty.jpg» пуст',
      );
      const big = Buffer.alloc(SIGNING_PHOTO_REPORT_LIMITS.maxFileSizeBytes + 1);
      big[0] = 0xff;
      big[1] = 0xd8;
      big[2] = 0xff;
      expect(() => validateSigningPhotoFiles([multerFile(big, 'big.jpg')])).toThrow('больше 15 МБ');
      expect(() =>
        validateSigningPhotoFiles([multerFile(Buffer.from('%PDF-1.7'), 'scan.pdf')]),
      ).toThrow('«scan.pdf» — не JPEG, PNG или WebP');
    });
  });

  describe('persistSigningPhotoReport', () => {
    let dir: string;

    beforeEach(() => {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'signing-photo-'));
    });

    afterEach(() => {
      fs.rmSync(dir, { recursive: true, force: true });
    });

    it('сохраняет снимки единым JPEG не длиннее maxSide, с применённым EXIF-поворотом и без EXIF', async () => {
      // 3000×2000 с EXIF orientation 6 (поворот на 90°) — как снимок с телефона
      const source = await sharp({
        create: { width: 3000, height: 2000, channels: 3, background: '#3c6ff0' },
      })
        .withMetadata({ orientation: 6 })
        .jpeg({ quality: 95 })
        .toBuffer();
      const out = await persistSigningPhotoReport('pkg1', [multerFile(source, 'Кухня.jpg')], {
        dir,
      });
      expect(out).toHaveLength(1);
      expect(out[0]!.fileName).toBe('Кухня.jpg');
      expect(out[0]!.fileUrl).toMatch(/^\/uploads\/photo\/signing\/pkg1_\d+_0\.jpg$/);

      const saved = fs.readdirSync(dir);
      expect(saved).toHaveLength(1);
      const meta = await sharp(fs.readFileSync(path.join(dir, saved[0]!))).metadata();
      expect(meta.format).toBe('jpeg');
      // Поворот на 90° применён: длинная сторона (3000) стала высотой
      expect(meta.width).toBe(1365);
      expect(meta.height).toBe(SIGNING_PHOTO_REPORT_LIMITS.maxSide);
      // EXIF убран: ориентация уже применена, геолокация не уходит заказчику
      expect(meta.orientation).toBeUndefined();
      expect(meta.exif).toBeUndefined();
    });

    it('не увеличивает маленькие снимки и нумерует файлы по порядку', async () => {
      const small = await image('png', 40, 24);
      const out = await persistSigningPhotoReport(
        'pkg2',
        [multerFile(small, 'a.png'), multerFile(small, 'b.png')],
        { dir },
      );
      expect(out.map((p) => p.fileUrl.split('/').pop())).toEqual([
        expect.stringMatching(/^pkg2_\d+_0\.jpg$/),
        expect.stringMatching(/^pkg2_\d+_1\.jpg$/),
      ]);
      const saved = fs.readFileSync(path.join(dir, path.basename(out[0]!.fileUrl)));
      const meta = await sharp(saved).metadata();
      expect(meta.width).toBe(40);
      expect(meta.height).toBe(24);
    });

    it('пустой список — пустой отчёт без записи на диск', async () => {
      const out = await persistSigningPhotoReport('pkg3', [], { dir });
      expect(out).toEqual([]);
      expect(fs.readdirSync(dir)).toEqual([]);
    });
  });

  describe('safePhotoName / normalizeSigningPhotoReport', () => {
    it('убирает каталог и служебные символы из имени', () => {
      expect(safePhotoName('C:\\Users\\Иванов\\Фото\\кухня.jpg')).toBe('кухня.jpg');
      expect(safePhotoName('../../etc/passwd')).toBe('passwd');
      expect(safePhotoName('a\u0000b\u001fc.png')).toBe('abc.png');
      expect(safePhotoName('x'.repeat(500)).length).toBe(200);
      expect(safePhotoName('')).toBe('');
    });

    it('читает фотоотчёт: не массив → пусто, чужие URL отбрасываются, лимит 12', () => {
      expect(normalizeSigningPhotoReport(null)).toEqual([]);
      expect(normalizeSigningPhotoReport({})).toEqual([]);
      expect(normalizeSigningPhotoReport('[]')).toEqual([]);
      expect(
        normalizeSigningPhotoReport([
          { fileUrl: '/uploads/photo/signing/a.jpg', fileName: 'a.jpg' },
          { fileUrl: 'https://evil.example/x.jpg', fileName: 'x.jpg' },
          { fileUrl: '/uploads/contract-document-packages/signing/b.pdf', fileName: 'b.pdf' },
          null,
          { fileName: 'no-url' },
          { fileUrl: '/uploads/photo/signing/c.jpg' },
        ]),
      ).toEqual([
        { fileUrl: '/uploads/photo/signing/a.jpg', fileName: 'a.jpg' },
        { fileUrl: '/uploads/photo/signing/c.jpg', fileName: 'Фото' },
      ]);
      const many = Array.from({ length: 20 }, (_, i) => ({
        fileUrl: `/uploads/photo/signing/${i}.jpg`,
        fileName: `${i}.jpg`,
      }));
      expect(normalizeSigningPhotoReport(many)).toHaveLength(12);
    });
  });

  describe('signingStageAllowsPhotoReport', () => {
    it('фотоотчёт — только к актам', () => {
      expect(signingStageAllowsPhotoReport('ACT_ACCEPTANCE')).toBe(true);
      expect(signingStageAllowsPhotoReport('ACT_START')).toBe(true);
      expect(signingStageAllowsPhotoReport('CONTRACT')).toBe(false);
      expect(signingStageAllowsPhotoReport('ADDENDUM')).toBe(false);
      expect(signingStageAllowsPhotoReport(null)).toBe(false);
    });
  });
});
