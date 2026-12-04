import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PrismaService } from '../../database/prisma.service';
import { PhotoTemplateController } from './photo-template.controller';
import { PhotoTemplateService } from './photo-template.service';

const validConfig = () => ({
  enabled: true,
  image: {
    url: '/uploads/photo-template/photo-template-1-abcdef123456.png',
    width: 3024,
    height: 4032,
  },
  backgroundColor: '#ffffff',
  colorReplacements: [],
  photoWindow: { x: 0, y: 174, width: 3024, height: 3679 },
  fonts: [],
  zones: [],
});

/** Раздел «Шаблон фото»: конфиг и файлы шаблона на настоящем HTTP-сервере Nest. */
describe('admin/photo-template', () => {
  // guards подменяем — проверяем сами эндпоинты, а не JWT
  let app: INestApplication;
  let tmpDir: string;
  let cwdSpy: jest.SpyInstance;
  const prisma = {
    photoTemplateSettings: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
  };
  const assetsDir = () => path.join(tmpDir, 'uploads', 'photo-template');
  // на Windows свежий файл иногда на мгновение держит антивирус или индексатор — без повторов
  // rmSync изредка падает с ENOTEMPTY уже после успешного теста
  const removeDir = (dir: string) =>
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 40 });

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'photo-template-endpoint-'));
    cwdSpy = jest.spyOn(process, 'cwd').mockReturnValue(tmpDir);

    const moduleRef = await Test.createTestingModule({
      controllers: [PhotoTemplateController],
      providers: [PhotoTemplateService, { provide: PrismaService, useValue: prisma }],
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

  describe('GET /admin/photo-template', () => {
    it('возвращает пустой конфиг, пока шаблон ни разу не сохраняли', async () => {
      prisma.photoTemplateSettings.findUnique.mockResolvedValue(null);

      const res = await request(app.getHttpServer()).get('/admin/photo-template');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ config: null, updatedAt: null });
    });

    it('возвращает сохранённый конфиг', async () => {
      const config = validConfig();
      prisma.photoTemplateSettings.findUnique.mockResolvedValue({
        config,
        updatedAt: new Date('2026-12-04T10:00:00.000Z'),
      });

      const res = await request(app.getHttpServer()).get('/admin/photo-template');

      expect(res.status).toBe(200);
      expect(res.body.config).toEqual(config);
      expect(res.body.updatedAt).toBe('2026-12-04T10:00:00.000Z');
    });
  });

  describe('PUT /admin/photo-template', () => {
    it('сохраняет конфиг в единственную строку main', async () => {
      const config = validConfig();
      prisma.photoTemplateSettings.upsert.mockResolvedValue({
        config,
        updatedAt: new Date('2026-12-04T10:00:00.000Z'),
      });

      const res = await request(app.getHttpServer()).put('/admin/photo-template').send({ config });

      expect(res.status).toBe(200);
      expect(res.body.config).toEqual(config);
      expect(prisma.photoTemplateSettings.upsert).toHaveBeenCalledWith({
        where: { id: 'main' },
        update: { config },
        create: { id: 'main', config },
      });
    });

    it.each([
      ['без макета', { ...validConfig(), image: undefined }],
      ['без адреса макета', { ...validConfig(), image: { width: 3024, height: 4032 } }],
      ['без размеров макета', { ...validConfig(), image: { url: '/a.png' } }],
      ['без окна под фото', { ...validConfig(), photoWindow: undefined }],
      [
        'с окном нулевой ширины',
        { ...validConfig(), photoWindow: { x: 0, y: 0, width: 0, height: 10 } },
      ],
      ['со зонами не списком', { ...validConfig(), zones: {} }],
    ])('отклоняет конфиг %s и ничего не пишет в базу', async (_label, config) => {
      const res = await request(app.getHttpServer()).put('/admin/photo-template').send({ config });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Некорректная структура шаблона');
      expect(prisma.photoTemplateSettings.upsert).not.toHaveBeenCalled();
    });

    it('отклоняет запрос без config и config-не-объект', async () => {
      const withoutConfig = await request(app.getHttpServer())
        .put('/admin/photo-template')
        .send({});
      const arrayConfig = await request(app.getHttpServer())
        .put('/admin/photo-template')
        .send({ config: [] });

      expect(withoutConfig.status).toBe(400);
      expect(arrayConfig.status).toBe(400);
      expect(prisma.photoTemplateSettings.upsert).not.toHaveBeenCalled();
    });
  });

  describe('POST /admin/photo-template/assets', () => {
    it('сохраняет PNG-макет в uploads/photo-template и возвращает относительный путь', async () => {
      const content = Buffer.from('png-bytes-frame');

      const res = await request(app.getHttpServer())
        .post('/admin/photo-template/assets')
        .attach('file', content, 'frame.png');

      expect(res.status).toBe(201);
      expect(res.body.url).toMatch(
        /^\/uploads\/photo-template\/photo-template-\d+-[0-9a-f]{12}\.png$/,
      );

      const saved = fs.readdirSync(assetsDir());
      expect(saved).toEqual([path.basename(res.body.url)]);
      expect(fs.readFileSync(path.join(assetsDir(), saved[0])).equals(content)).toBe(true);
    });

    it('принимает файлы шрифтов', async () => {
      const ttf = await request(app.getHttpServer())
        .post('/admin/photo-template/assets')
        .attach('file', Buffer.from('ttf-bytes'), 'FuturaPT-Medium.ttf');
      const woff2 = await request(app.getHttpServer())
        .post('/admin/photo-template/assets')
        .attach('file', Buffer.from('woff2-bytes'), 'brand.woff2');

      expect(ttf.status).toBe(201);
      expect(ttf.body.url).toMatch(/\.ttf$/);
      expect(woff2.status).toBe(201);
      expect(woff2.body.url).toMatch(/\.woff2$/);
    });

    it('приводит .JPG к нижнему регистру', async () => {
      const res = await request(app.getHttpServer())
        .post('/admin/photo-template/assets')
        .attach('file', Buffer.from('jpg-bytes'), 'LOGO.JPG');

      expect(res.status).toBe(201);
      expect(res.body.url).toMatch(/\.jpg$/);
    });

    it('отклоняет SVG и ничего не пишет на диск', async () => {
      const res = await request(app.getHttpServer())
        .post('/admin/photo-template/assets')
        .attach('file', Buffer.from('<svg onload="alert(1)"/>'), 'icon.svg');

      expect(res.status).toBe(400);
      expect(res.body.message).toBe(
        'Допустимы только изображения (png, jpg, webp, gif) и шрифты (ttf, otf, woff, woff2)',
      );
      expect(fs.existsSync(assetsDir()) ? fs.readdirSync(assetsDir()) : []).toEqual([]);
    });

    it('отвечает 409, если файл не передан', async () => {
      const res = await request(app.getHttpServer()).post('/admin/photo-template/assets');

      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Файл не загружен');
    });
  });
});
