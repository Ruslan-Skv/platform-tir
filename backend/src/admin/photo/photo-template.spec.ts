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

/** Прежний формат шаблона (version 1): PNG-макет с окном и зонами. */
const legacyDocument = () => ({
  version: 1,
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

/** Формат слоёв (version 2): холст и список слоёв снизу вверх. */
const layeredDocument = () => ({
  version: 2,
  canvas: { width: 3024, height: 4032 },
  layers: [{ id: 'photo', type: 'photo', x: 0, y: 0, width: 3024, height: 4032 }],
});

const templateRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'tpl-1',
  name: 'Шаблон фото',
  document: layeredDocument(),
  isEnabled: true,
  isDefault: true,
  sortOrder: 0,
  createdAt: new Date('2026-12-04T10:00:00.000Z'),
  updatedAt: new Date('2026-12-05T11:00:00.000Z'),
  ...overrides,
});

const fontRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'font-1',
  family: 'Futura PT',
  weight: 500,
  style: 'normal',
  url: '/uploads/photo-template/photo-template-1-abcdef123456.ttf',
  fileName: 'FuturaPT-Medium.ttf',
  createdAt: new Date('2026-12-04T10:00:00.000Z'),
  ...overrides,
});

/** Раздел «Шаблоны фото»: библиотека шаблонов, шрифты и файлы шаблонов на настоящем HTTP-сервере Nest. */
describe('admin/photo-template', () => {
  // guards подменяем — проверяем сами эндпоинты, а не JWT
  let app: INestApplication;
  let tmpDir: string;
  let cwdSpy: jest.SpyInstance;
  const prisma = {
    photoTemplate: {
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      delete: jest.fn(),
    },
    photoTemplateFont: {
      findMany: jest.fn(),
      create: jest.fn(),
      findUnique: jest.fn(),
      delete: jest.fn(),
    },
    $transaction: jest.fn(),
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
    // последовательность операций выполняется сразу; интерактивная — теми же моками
    prisma.$transaction.mockImplementation((ops: unknown) =>
      typeof ops === 'function' ? ops(prisma) : Promise.all(ops as unknown[]),
    );
  });

  afterEach(() => {
    removeDir(path.join(tmpDir, 'uploads'));
  });

  describe('GET /admin/photo-template', () => {
    it('возвращает пустую библиотеку, пока шаблонов нет', async () => {
      prisma.photoTemplate.findMany.mockResolvedValue([]);

      const res = await request(app.getHttpServer()).get('/admin/photo-template');

      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
      expect(prisma.photoTemplate.findMany).toHaveBeenCalledWith({
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      });
    });

    it('возвращает шаблоны с документом и датами в ISO', async () => {
      prisma.photoTemplate.findMany.mockResolvedValue([templateRow()]);

      const res = await request(app.getHttpServer()).get('/admin/photo-template');

      expect(res.status).toBe(200);
      expect(res.body).toEqual([
        {
          id: 'tpl-1',
          name: 'Шаблон фото',
          document: layeredDocument(),
          isEnabled: true,
          isDefault: true,
          sortOrder: 0,
          createdAt: '2026-12-04T10:00:00.000Z',
          updatedAt: '2026-12-05T11:00:00.000Z',
        },
      ]);
    });

    it('показывает шаблон с не-объектом в документе как пустой документ', async () => {
      prisma.photoTemplate.findMany.mockResolvedValue([templateRow({ document: [1, 2] })]);

      const res = await request(app.getHttpServer()).get('/admin/photo-template');

      expect(res.status).toBe(200);
      expect(res.body[0].document).toEqual({});
    });
  });

  describe('POST /admin/photo-template', () => {
    it('создаёт шаблон; первый в библиотеке становится основным', async () => {
      prisma.photoTemplate.count.mockResolvedValue(0);
      prisma.photoTemplate.create.mockImplementation(
        async (args: { data: Record<string, unknown> }) =>
          templateRow({ ...args.data, id: 'tpl-1' }),
      );

      const res = await request(app.getHttpServer())
        .post('/admin/photo-template')
        .send({ name: '  Классика  ', document: layeredDocument() });

      expect(res.status).toBe(201);
      expect(prisma.photoTemplate.create).toHaveBeenCalledWith({
        data: {
          name: 'Классика',
          document: layeredDocument(),
          isDefault: true,
          sortOrder: 0,
        },
      });
      expect(res.body.name).toBe('Классика');
    });

    it('не делает основным шаблон, созданный не первым', async () => {
      prisma.photoTemplate.count.mockResolvedValue(2);
      prisma.photoTemplate.create.mockResolvedValue(
        templateRow({ isDefault: false, sortOrder: 2 }),
      );

      const res = await request(app.getHttpServer())
        .post('/admin/photo-template')
        .send({ name: 'История', document: layeredDocument() });

      expect(res.status).toBe(201);
      expect(prisma.photoTemplate.create).toHaveBeenCalledWith({
        data: {
          name: 'История',
          document: layeredDocument(),
          isDefault: false,
          sortOrder: 2,
        },
      });
    });

    it('принимает и прежний формат (PNG-макет), и формат слоёв', async () => {
      prisma.photoTemplate.count.mockResolvedValue(0);
      prisma.photoTemplate.create.mockResolvedValue(templateRow());

      for (const document of [legacyDocument(), layeredDocument()]) {
        const res = await request(app.getHttpServer())
          .post('/admin/photo-template')
          .send({ name: 'Шаблон', document });

        expect(res.status).toBe(201);
      }
    });

    it.each([
      ['без названия', { name: undefined, document: layeredDocument() }],
      ['с пустым названием', { name: '   ', document: layeredDocument() }],
      ['без документа', { name: 'Шаблон', document: undefined }],
      ['с документом-массивом', { name: 'Шаблон', document: [] }],
      ['с документом слоёв без холста', { name: 'Шаблон', document: { version: 2, layers: [] } }],
      [
        'с документом слоёв с нулевым холстом',
        { name: 'Шаблон', document: { version: 2, canvas: { width: 0, height: 100 }, layers: [] } },
      ],
      [
        'с документом слоёв со слоями не списком',
        { name: 'Шаблон', document: { version: 2, canvas: { width: 10, height: 10 }, layers: {} } },
      ],
      [
        'с прежним конфигом без макета',
        { name: 'Шаблон', document: { ...legacyDocument(), image: undefined } },
      ],
      [
        'с прежним конфигом с окном нулевой ширины',
        {
          name: 'Шаблон',
          document: {
            ...legacyDocument(),
            photoWindow: { x: 0, y: 0, width: 0, height: 10 },
          },
        },
      ],
      [
        'с прежним конфигом со зонами не списком',
        { name: 'Шаблон', document: { ...legacyDocument(), zones: {} } },
      ],
    ])('отклоняет шаблон %s и ничего не пишет в базу', async (_label, body) => {
      const res = await request(app.getHttpServer()).post('/admin/photo-template').send(body);

      expect(res.status).toBe(400);
      expect(prisma.photoTemplate.create).not.toHaveBeenCalled();
    });

    it.each([
      ['с документом слоёв без холста', { version: 2, layers: [] }],
      [
        'с документом слоёв с нулевым холстом',
        { version: 2, canvas: { width: 0, height: 100 }, layers: [] },
      ],
      [
        'с прежним конфигом с окном нулевой ширины',
        { ...legacyDocument(), photoWindow: { x: 0, y: 0, width: 0, height: 10 } },
      ],
    ])('на документ %s отвечает сообщением о структуре шаблона', async (_label, document) => {
      const res = await request(app.getHttpServer())
        .post('/admin/photo-template')
        .send({ name: 'Шаблон', document });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Некорректная структура шаблона');
    });

    it('подрезает пробелы в названии и отклоняет пустое', async () => {
      const res = await request(app.getHttpServer())
        .post('/admin/photo-template')
        .send({ name: '   ', document: layeredDocument() });

      expect(res.status).toBe(400);
      expect(res.body.message).toEqual(['Название шаблона не может быть пустым']);
    });

    it('отклоняет чужие поля', async () => {
      const res = await request(app.getHttpServer())
        .post('/admin/photo-template')
        .send({ name: 'Шаблон', document: layeredDocument(), isDefault: true });

      expect(res.status).toBe(400);
      expect(prisma.photoTemplate.create).not.toHaveBeenCalled();
    });
  });

  describe('PUT /admin/photo-template/:id', () => {
    beforeEach(() => {
      prisma.photoTemplate.findUnique.mockResolvedValue(templateRow());
      prisma.photoTemplate.update.mockImplementation(
        async (args: { data: Record<string, unknown> }) => templateRow({ ...args.data }),
      );
    });

    it('обновляет название, документ и доступность', async () => {
      const document = { ...layeredDocument(), canvas: { width: 1000, height: 1000 } };
      const res = await request(app.getHttpServer())
        .put('/admin/photo-template/tpl-1')
        .send({ name: ' Новое имя ', document, isEnabled: false, sortOrder: 3 });

      expect(res.status).toBe(200);
      expect(prisma.photoTemplate.update).toHaveBeenCalledWith({
        where: { id: 'tpl-1' },
        data: { name: 'Новое имя', document, isEnabled: false, sortOrder: 3 },
      });
    });

    it('меняет только переданные поля', async () => {
      const res = await request(app.getHttpServer())
        .put('/admin/photo-template/tpl-1')
        .send({ isEnabled: false });

      expect(res.status).toBe(200);
      expect(prisma.photoTemplate.update).toHaveBeenCalledWith({
        where: { id: 'tpl-1' },
        data: { isEnabled: false },
      });
    });

    it('отвечает 404, если шаблона нет', async () => {
      prisma.photoTemplate.findUnique.mockResolvedValue(null);

      const res = await request(app.getHttpServer())
        .put('/admin/photo-template/missing')
        .send({ name: 'Новое имя' });

      expect(res.status).toBe(404);
      expect(res.body.message).toBe('Шаблон не найден');
      expect(prisma.photoTemplate.update).not.toHaveBeenCalled();
    });

    it('отклоняет некорректный документ и пустое название', async () => {
      const badDocument = await request(app.getHttpServer())
        .put('/admin/photo-template/tpl-1')
        .send({ document: { version: 2, canvas: { width: -1, height: 10 }, layers: [] } });
      const blankName = await request(app.getHttpServer())
        .put('/admin/photo-template/tpl-1')
        .send({ name: '  ' });

      expect(badDocument.status).toBe(400);
      expect(badDocument.body.message).toBe('Некорректная структура шаблона');
      expect(blankName.status).toBe(400);
      expect(prisma.photoTemplate.update).not.toHaveBeenCalled();
    });
  });

  describe('PUT /admin/photo-template/:id/default', () => {
    it('снимает отметку с остальных и включает выбранный шаблон', async () => {
      prisma.photoTemplate.findUnique.mockResolvedValue(
        templateRow({ isDefault: false, isEnabled: false }),
      );
      prisma.photoTemplate.updateMany.mockResolvedValue({ count: 1 });
      prisma.photoTemplate.update.mockResolvedValue(
        templateRow({ id: 'tpl-2', name: 'История', isDefault: true, isEnabled: true }),
      );

      const res = await request(app.getHttpServer()).put('/admin/photo-template/tpl-2/default');

      expect(res.status).toBe(200);
      // одна транзакция: снять отметку с остальных и поставить выбранному
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.photoTemplate.updateMany).toHaveBeenCalledWith({
        where: { isDefault: true, NOT: { id: 'tpl-2' } },
        data: { isDefault: false },
      });
      expect(prisma.photoTemplate.update).toHaveBeenCalledWith({
        where: { id: 'tpl-2' },
        data: { isDefault: true, isEnabled: true },
      });
      expect(res.body).toEqual(
        expect.objectContaining({ id: 'tpl-2', isDefault: true, isEnabled: true }),
      );
    });

    it('отвечает 404, если шаблона нет', async () => {
      prisma.photoTemplate.findUnique.mockResolvedValue(null);

      const res = await request(app.getHttpServer()).put('/admin/photo-template/missing/default');

      expect(res.status).toBe(404);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('DELETE /admin/photo-template/:id', () => {
    beforeEach(() => {
      prisma.photoTemplate.findUnique.mockResolvedValue(templateRow());
      prisma.photoTemplate.delete.mockResolvedValue(templateRow());
    });

    it('удаляет шаблон, когда остался другой основной', async () => {
      prisma.photoTemplate.findFirst.mockResolvedValue(
        templateRow({ id: 'tpl-2', isDefault: true }),
      );

      const res = await request(app.getHttpServer()).delete('/admin/photo-template/tpl-1');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ id: 'tpl-1' });
      expect(prisma.photoTemplate.findFirst).toHaveBeenNthCalledWith(1, {
        where: { isEnabled: true },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      });
      expect(prisma.photoTemplate.update).not.toHaveBeenCalled();
    });

    it('после удаления основного назначает основной первый доступный из оставшихся', async () => {
      prisma.photoTemplate.findFirst.mockResolvedValue(
        templateRow({ id: 'tpl-3', isDefault: false }),
      );

      const res = await request(app.getHttpServer()).delete('/admin/photo-template/tpl-1');

      expect(res.status).toBe(200);
      expect(prisma.photoTemplate.update).toHaveBeenCalledWith({
        where: { id: 'tpl-3' },
        data: { isDefault: true },
      });
    });

    it('если доступных не осталось, основным становится любой из оставшихся', async () => {
      prisma.photoTemplate.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(templateRow({ id: 'tpl-4', isEnabled: false, isDefault: false }));

      await request(app.getHttpServer()).delete('/admin/photo-template/tpl-1');

      expect(prisma.photoTemplate.findFirst).toHaveBeenNthCalledWith(2, {
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      });
      expect(prisma.photoTemplate.update).toHaveBeenCalledWith({
        where: { id: 'tpl-4' },
        data: { isDefault: true },
      });
    });

    it('после удаления последнего шаблона никого не назначает', async () => {
      prisma.photoTemplate.findFirst.mockResolvedValue(null);

      const res = await request(app.getHttpServer()).delete('/admin/photo-template/tpl-1');

      expect(res.status).toBe(200);
      expect(prisma.photoTemplate.findFirst).toHaveBeenCalledTimes(2);
      expect(prisma.photoTemplate.update).not.toHaveBeenCalled();
    });

    it('отвечает 404, если шаблона нет', async () => {
      prisma.photoTemplate.findUnique.mockResolvedValue(null);

      const res = await request(app.getHttpServer()).delete('/admin/photo-template/missing');

      expect(res.status).toBe(404);
      expect(prisma.photoTemplate.delete).not.toHaveBeenCalled();
    });
  });

  describe('шрифты', () => {
    const fontInput = {
      family: ' Futura PT ',
      weight: 500,
      style: 'normal',
      url: '/uploads/photo-template/photo-template-1-abcdef123456.ttf',
      fileName: 'FuturaPT-Medium.ttf',
    };

    it('GET /fonts возвращает библиотеку шрифтов', async () => {
      prisma.photoTemplateFont.findMany.mockResolvedValue([fontRow()]);

      const res = await request(app.getHttpServer()).get('/admin/photo-template/fonts');

      expect(res.status).toBe(200);
      expect(res.body).toEqual([
        {
          id: 'font-1',
          family: 'Futura PT',
          weight: 500,
          style: 'normal',
          url: fontInput.url,
          fileName: 'FuturaPT-Medium.ttf',
          createdAt: '2026-12-04T10:00:00.000Z',
        },
      ]);
    });

    it('POST /fonts добавляет файл шрифта', async () => {
      prisma.photoTemplateFont.create.mockImplementation(
        async (args: { data: Record<string, unknown> }) => fontRow({ ...args.data }),
      );

      const res = await request(app.getHttpServer())
        .post('/admin/photo-template/fonts')
        .send(fontInput);

      expect(res.status).toBe(201);
      expect(prisma.photoTemplateFont.create).toHaveBeenCalledWith({
        data: {
          family: 'Futura PT',
          weight: 500,
          style: 'normal',
          url: fontInput.url,
          fileName: 'FuturaPT-Medium.ttf',
        },
      });
    });

    it.each([
      ['с пустым семейством', { ...fontInput, family: '  ' }],
      ['с насыщенностью вне 100–900', { ...fontInput, weight: 50 }],
      ['с неизвестным начертанием', { ...fontInput, style: 'oblique' }],
      ['без файла', { ...fontInput, url: '' }],
    ])('POST /fonts отклоняет шрифт %s', async (_label, body) => {
      const res = await request(app.getHttpServer()).post('/admin/photo-template/fonts').send(body);

      expect(res.status).toBe(400);
      expect(prisma.photoTemplateFont.create).not.toHaveBeenCalled();
    });

    it('DELETE /fonts/:id удаляет шрифт', async () => {
      prisma.photoTemplateFont.findUnique.mockResolvedValue(fontRow());

      const res = await request(app.getHttpServer()).delete('/admin/photo-template/fonts/font-1');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ id: 'font-1' });
      expect(prisma.photoTemplateFont.delete).toHaveBeenCalledWith({ where: { id: 'font-1' } });
    });

    it('DELETE /fonts/:id отвечает 404, если шрифта нет', async () => {
      prisma.photoTemplateFont.findUnique.mockResolvedValue(null);

      const res = await request(app.getHttpServer()).delete('/admin/photo-template/fonts/missing');

      expect(res.status).toBe(404);
      expect(res.body.message).toBe('Шрифт не найден');
      expect(prisma.photoTemplateFont.delete).not.toHaveBeenCalled();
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
