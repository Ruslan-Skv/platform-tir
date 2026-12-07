import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PrismaService } from '../../database/prisma.service';
import { PhotoService } from './photo.service';
import { PhotoController } from './photo.controller';

/** Фото в рамке шаблона: загрузка пары «кадр + оригинал» и привязка к объекту на настоящем HTTP-сервере Nest. */
/**
 * На Windows свежий файл иногда на мгновение держит антивирус или индексатор — без повторов
 * rmSync изредка падает с ENOTEMPTY уже после успешного теста.
 */
const removeDir = (dir: string) =>
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 40 });

describe('фото в рамке шаблона', () => {
  // guards подменяем — проверяем сами эндпоинты, а не JWT
  let app: INestApplication;
  let tmpDir: string;
  let cwdSpy: jest.SpyInstance;
  const prisma = {
    photoProject: { findUnique: jest.fn() },
    photo: { count: jest.fn(), create: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
    $transaction: jest.fn(),
  };
  const photosDir = () => path.join(tmpDir, 'uploads', 'photo');
  const listing = () => (fs.existsSync(photosDir()) ? fs.readdirSync(photosDir()).sort() : []);
  const writeUpload = (name: string) => {
    fs.mkdirSync(photosDir(), { recursive: true });
    fs.writeFileSync(path.join(photosDir(), name), 'bytes');
  };

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'photo-framed-endpoint-'));
    cwdSpy = jest.spyOn(process, 'cwd').mockReturnValue(tmpDir);

    const moduleRef = await Test.createTestingModule({
      controllers: [PhotoController],
      providers: [PhotoService, { provide: PrismaService, useValue: prisma }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleRef.createNestApplication();
    // как в main.ts: whitelist + запрет чужих полей
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    cwdSpy.mockRestore();
    removeDir(tmpDir);
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    removeDir(path.join(tmpDir, 'uploads'));
  });

  describe('POST /admin/photo/upload-framed', () => {
    it('сохраняет кадр и оригинал под именами с общим суффиксом и не оставляет временных файлов', async () => {
      const framed = Buffer.from('framed-jpeg-bytes');
      const original = Buffer.from('original-jpeg-bytes');

      const res = await request(app.getHttpServer())
        .post('/admin/photo/upload-framed')
        .field('framing', JSON.stringify({ fit: 'cover', zoom: 1, offsetX: 0.5, offsetY: 0.5 }))
        .attach('framed', framed, 'framed.jpg')
        .attach('original', original, 'IMG_0001.jpg');

      expect(res.status).toBe(201);
      // как у обычной upload: путь с префиксом хоста из API_BASE_URL (в тесте — хост запроса)
      expect(res.body.imageUrl).toMatch(/\/uploads\/photo\/photo-\d+-[0-9a-f]{12}\.jpg$/);
      expect(res.body.originalImageUrl).toMatch(
        /\/uploads\/photo\/photo-\d+-[0-9a-f]{12}-orig\.jpg$/,
      );

      const framedStamp = path.basename(res.body.imageUrl).replace(/^photo-|\.jpg$/g, '');
      expect(path.basename(res.body.originalImageUrl)).toBe(`photo-${framedStamp}-orig.jpg`);

      expect(listing()).toEqual(
        [path.basename(res.body.imageUrl), path.basename(res.body.originalImageUrl)].sort(),
      );
      expect(
        fs.readFileSync(path.join(photosDir(), path.basename(res.body.imageUrl))).equals(framed),
      ).toBe(true);
      expect(
        fs
          .readFileSync(path.join(photosDir(), path.basename(res.body.originalImageUrl)))
          .equals(original),
      ).toBe(true);
    });

    it('сохраняет кадр без оригинала', async () => {
      const res = await request(app.getHttpServer())
        .post('/admin/photo/upload-framed')
        .attach('framed', Buffer.from('framed-jpeg-bytes'), 'framed.jpg');

      expect(res.status).toBe(201);
      expect(res.body.originalImageUrl).toBeNull();
      expect(listing()).toEqual([path.basename(res.body.imageUrl)]);
    });

    it('приводит расширение к нижнему регистру', async () => {
      const res = await request(app.getHttpServer())
        .post('/admin/photo/upload-framed')
        .attach('framed', Buffer.from('framed-bytes'), 'framed.PNG');

      expect(res.status).toBe(201);
      expect(res.body.imageUrl).toMatch(/\.png$/);
    });

    it('отклоняет некорректные параметры кадра и ничего не пишет на диск', async () => {
      const notJson = await request(app.getHttpServer())
        .post('/admin/photo/upload-framed')
        .field('framing', '{zoom:')
        .attach('framed', Buffer.from('framed-bytes'), 'framed.jpg');
      const notObject = await request(app.getHttpServer())
        .post('/admin/photo/upload-framed')
        .field('framing', '[1,2]')
        .attach('framed', Buffer.from('framed-bytes'), 'framed.jpg');

      expect(notJson.status).toBe(400);
      expect(notJson.body.message).toBe('Параметры кадра (framing) — некорректный JSON');
      expect(notObject.status).toBe(400);
      expect(notObject.body.message).toBe('Параметры кадра (framing) должны быть объектом');
      expect(listing()).toEqual([]);
    });

    it('отвечает 409, если кадр не передан, и убирает временный файл оригинала', async () => {
      const res = await request(app.getHttpServer())
        .post('/admin/photo/upload-framed')
        .attach('original', Buffer.from('original-bytes'), 'photo.jpg');

      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Файл не загружен');
      expect(listing()).toEqual([]);
    });

    it('отклоняет файлы вне списка форматов', async () => {
      const res = await request(app.getHttpServer())
        .post('/admin/photo/upload-framed')
        .attach('framed', Buffer.from('<svg/>'), 'framed.svg');

      expect(res.status).toBe(400);
      expect(listing()).toEqual([]);
    });

    describe('replaceUrl — прежний кадр пересобранного фото', () => {
      const first = async () => {
        const res = await request(app.getHttpServer())
          .post('/admin/photo/upload-framed')
          .attach('framed', Buffer.from('first-frame'), 'framed.jpg');
        return res.body.imageUrl as string;
      };

      it('удаляет прежний кадр, если на него не ссылается ни одно фото (фото ещё не сохранено)', async () => {
        const oldUrl = await first();
        prisma.photo.count.mockResolvedValue(0);

        const res = await request(app.getHttpServer())
          .post('/admin/photo/upload-framed')
          .field('replaceUrl', oldUrl)
          .attach('framed', Buffer.from('second-frame'), 'framed.jpg');

        expect(res.status).toBe(201);
        expect(listing()).toEqual([path.basename(res.body.imageUrl)]);
        expect(prisma.photo.count).toHaveBeenCalledWith({
          where: {
            OR: [
              { imageUrl: { endsWith: `/uploads/photo/${path.basename(oldUrl)}` } },
              { originalImageUrl: { endsWith: `/uploads/photo/${path.basename(oldUrl)}` } },
            ],
          },
        });
      });

      it('оставляет прежний кадр, пока он привязан к фото', async () => {
        const oldUrl = await first();
        prisma.photo.count.mockResolvedValue(1);

        await request(app.getHttpServer())
          .post('/admin/photo/upload-framed')
          .field('replaceUrl', oldUrl)
          .attach('framed', Buffer.from('second-frame'), 'framed.jpg');

        expect(listing()).toHaveLength(2);
      });

      it('не трогает по адресу от клиента ничего, кроме кадра из загрузки с рамкой', async () => {
        const legacy = 'photo-1700000000000.jpg';
        const original = 'photo-1700000000000-abcdef012345-orig.jpg';
        const outside = 'image-1700000000000-abcdef012345.jpg';
        [legacy, original, outside].forEach(writeUpload);
        prisma.photo.count.mockResolvedValue(0);

        for (const name of [legacy, original, outside]) {
          const res = await request(app.getHttpServer())
            .post('/admin/photo/upload-framed')
            .field('replaceUrl', `https://example.com/uploads/photo/${name}`)
            .attach('framed', Buffer.from('frame'), 'framed.jpg');
          expect(res.status).toBe(201);
        }

        expect(listing()).toEqual(expect.arrayContaining([legacy, original, outside]));
        // три защищённых файла + три кадра из этих запросов
        expect(listing()).toHaveLength(6);
        expect(prisma.photo.count).not.toHaveBeenCalled();
      });

      it('прощает пустой и некорректный адрес', async () => {
        for (const replaceUrl of ['', 'http://', 42]) {
          const res = await request(app.getHttpServer())
            .post('/admin/photo/upload-framed')
            .field('replaceUrl', replaceUrl as string)
            .attach('framed', Buffer.from('frame'), 'framed.jpg');
          expect(res.status).toBe(201);
        }

        expect(prisma.photo.count).not.toHaveBeenCalled();
        expect(listing()).toHaveLength(3);
      });
    });
  });

  describe('PATCH /admin/photo/photos/:id — смена кадра у сохранённого фото', () => {
    const framed = 'photo-1700000000000-abcdef012345.jpg';
    const photoRow = (imageUrl: string) => ({ id: 'photo-1', imageUrl, originalImageUrl: null });

    beforeEach(() => {
      prisma.photo.findUnique.mockImplementation(async () =>
        photoRow(`https://example.com/uploads/photo/${framed}`),
      );
      prisma.photo.update.mockImplementation(async (args: { data: Record<string, unknown> }) => ({
        id: 'photo-1',
        ...args.data,
      }));
      prisma.photo.count.mockResolvedValue(0);
    });

    it('после смены кадра удаляет прежний файл, на который больше никто не ссылается', async () => {
      writeUpload(framed);

      const res = await request(app.getHttpServer())
        .patch('/admin/photo/photos/photo-1')
        .send({
          imageUrl: '/uploads/photo/photo-1799999999999-000000000000.jpg',
          framing: { fit: 'cover', zoom: 1.6 },
        });

      expect(res.status).toBe(200);
      expect(res.body.framing).toEqual({ fit: 'cover', zoom: 1.6 });
      expect(listing()).toEqual([]);
    });

    it('оставляет прежний файл, если им пользуется другое фото', async () => {
      writeUpload(framed);
      prisma.photo.count.mockResolvedValue(1);

      await request(app.getHttpServer())
        .patch('/admin/photo/photos/photo-1')
        .send({ imageUrl: '/uploads/photo/photo-1799999999999-000000000000.jpg' });

      expect(listing()).toEqual([framed]);
    });

    it('не трогает файл, если адрес кадра не менялся', async () => {
      writeUpload(framed);

      await request(app.getHttpServer())
        .patch('/admin/photo/photos/photo-1')
        .send({ framing: { fit: 'contain' } });

      expect(listing()).toEqual([framed]);
      expect(prisma.photo.count).not.toHaveBeenCalled();
    });

    it('запоминает шаблон, в который пересобран кадр', async () => {
      await request(app.getHttpServer()).patch('/admin/photo/photos/photo-1').send({
        imageUrl: '/uploads/photo/photo-1799999999999-000000000000.jpg',
        templateId: 'tpl-2',
      });

      expect(prisma.photo.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            imageUrl: '/uploads/photo/photo-1799999999999-000000000000.jpg',
            templateId: 'tpl-2',
          }),
        }),
      );
    });

    it('не трогает прежние файлы без случайного суффикса', async () => {
      const legacy = 'photo-1700000000000.jpg';
      prisma.photo.findUnique.mockImplementation(async () => photoRow(`/uploads/photo/${legacy}`));
      writeUpload(legacy);

      await request(app.getHttpServer())
        .patch('/admin/photo/photos/photo-1')
        .send({ imageUrl: '/uploads/photo/photo-1799999999999-000000000000.jpg' });

      expect(listing()).toEqual([legacy]);
    });
  });

  describe('POST /admin/photo/photos/batch', () => {
    const framing = { fit: 'cover', zoom: 1.5, offsetX: 0.2, offsetY: 0.5 };

    beforeEach(() => {
      prisma.photoProject.findUnique.mockResolvedValue({ id: 'project-1' });
      prisma.photo.count.mockResolvedValue(3);
      prisma.photo.create.mockImplementation(async (args: unknown) => args);
      prisma.$transaction.mockImplementation((ops: unknown[]) => Promise.all(ops));
    });

    it('сохраняет оригинал, параметры кадра и шаблон у каждого фото и продолжает нумерацию', async () => {
      const res = await request(app.getHttpServer())
        .post('/admin/photo/photos/batch')
        .send({
          projectId: 'project-1',
          photos: [
            {
              imageUrl: '/uploads/photo/photo-1.jpg',
              originalImageUrl: '/uploads/photo/photo-1-orig.jpg',
              framing,
              templateId: 'tpl-1',
            },
            { imageUrl: '/uploads/photo/photo-2.jpg' },
          ],
        });

      expect(res.status).toBe(201);
      expect(prisma.photo.create).toHaveBeenNthCalledWith(1, {
        data: {
          projectId: 'project-1',
          imageUrl: '/uploads/photo/photo-1.jpg',
          originalImageUrl: '/uploads/photo/photo-1-orig.jpg',
          framing,
          templateId: 'tpl-1',
          sortOrder: 3,
        },
      });
      expect(prisma.photo.create).toHaveBeenNthCalledWith(2, {
        data: {
          projectId: 'project-1',
          imageUrl: '/uploads/photo/photo-2.jpg',
          originalImageUrl: undefined,
          framing: undefined,
          sortOrder: 4,
        },
      });
    });

    it('понимает прежний формат с одним списком imageUrls', async () => {
      const res = await request(app.getHttpServer())
        .post('/admin/photo/photos/batch')
        .send({ projectId: 'project-1', imageUrls: ['/uploads/photo/a.jpg'] });

      expect(res.status).toBe(201);
      expect(prisma.photo.create).toHaveBeenCalledWith({
        data: {
          projectId: 'project-1',
          imageUrl: '/uploads/photo/a.jpg',
          originalImageUrl: undefined,
          framing: undefined,
          sortOrder: 3,
        },
      });
    });

    it('отклоняет пустой список и framing-не-объект', async () => {
      const empty = await request(app.getHttpServer())
        .post('/admin/photo/photos/batch')
        .send({ projectId: 'project-1', photos: [] });
      const badFraming = await request(app.getHttpServer())
        .post('/admin/photo/photos/batch')
        .send({ projectId: 'project-1', photos: [{ imageUrl: '/a.jpg', framing: 'cover' }] });
      const withoutProject = await request(app.getHttpServer())
        .post('/admin/photo/photos/batch')
        .send({ photos: [{ imageUrl: '/a.jpg' }] });

      expect(empty.status).toBe(400);
      expect(badFraming.status).toBe(400);
      expect(withoutProject.status).toBe(400);
      expect(prisma.photo.create).not.toHaveBeenCalled();
    });
  });
});
