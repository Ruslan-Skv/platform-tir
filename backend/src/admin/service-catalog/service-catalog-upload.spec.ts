import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ServiceCatalogBlockService } from './service-catalog-block.service';
import { ServiceCatalogCategoriesService } from './service-catalog-categories.service';
import { ServiceCatalogController } from './service-catalog.controller';
import { ServiceCatalogItemsService } from './service-catalog-items.service';
import { ServiceCatalogPublicService } from './service-catalog-public.service';
import { ServiceCatalogService } from './service-catalog.service';

/** Эндпоинт загрузки на настоящем HTTP-сервере Nest: multipart, лимиты и fileFilter. */
describe('POST /admin/service-catalog/upload', () => {
  // guards подменяем — проверяем саму загрузку, а не JWT
  let app: INestApplication;
  let tmpDir: string;
  let cwdSpy: jest.SpyInstance;
  const uploadsDir = () => path.join(tmpDir, 'uploads', 'service-catalog');

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'service-catalog-endpoint-'));
    cwdSpy = jest.spyOn(process, 'cwd').mockReturnValue(tmpDir);

    const moduleRef = await Test.createTestingModule({
      controllers: [ServiceCatalogController],
      providers: [
        ServiceCatalogService,
        { provide: ServiceCatalogBlockService, useValue: {} },
        { provide: ServiceCatalogCategoriesService, useValue: {} },
        { provide: ServiceCatalogItemsService, useValue: {} },
        { provide: ServiceCatalogPublicService, useValue: {} },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    cwdSpy.mockRestore();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  afterEach(() => {
    fs.rmSync(path.join(tmpDir, 'uploads'), { recursive: true, force: true });
  });

  it('сохраняет картинку в uploads/service-catalog и возвращает относительный путь', async () => {
    const content = Buffer.from('RIFF0000WEBP-card-background');

    const res = await request(app.getHttpServer())
      .post('/admin/service-catalog/upload')
      .attach('file', content, 'card-background.webp');

    expect(res.status).toBe(201);
    expect(res.body.imageUrl).toMatch(
      /^\/uploads\/service-catalog\/service-catalog-\d+-[0-9a-f]{12}\.webp$/,
    );

    const saved = fs.readdirSync(uploadsDir());
    expect(saved).toEqual([path.basename(res.body.imageUrl)]);
    expect(fs.readFileSync(path.join(uploadsDir(), saved[0])).equals(content)).toBe(true);
  });

  it('определяет расширение по MIME-типу, если у файла его нет', async () => {
    const res = await request(app.getHttpServer())
      .post('/admin/service-catalog/upload')
      .attach('file', Buffer.from('png-bytes'), { filename: 'blob', contentType: 'image/png' });

    expect(res.status).toBe(201);
    expect(res.body.imageUrl).toMatch(/\.png$/);
  });

  it('приводит .JPG к нижнему регистру', async () => {
    const res = await request(app.getHttpServer())
      .post('/admin/service-catalog/upload')
      .attach('file', Buffer.from('jpg-bytes'), 'PHOTO.JPG');

    expect(res.status).toBe(201);
    expect(res.body.imageUrl).toMatch(/\.jpg$/);
  });

  it('отклоняет форматы вне списка и ничего не пишет на диск', async () => {
    const res = await request(app.getHttpServer())
      .post('/admin/service-catalog/upload')
      .attach('file', Buffer.from('<svg onload="alert(1)"/>'), 'icon.svg');

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Допустимы только изображения: jpg, png, webp, gif');
    expect(fs.existsSync(uploadsDir()) ? fs.readdirSync(uploadsDir()) : []).toEqual([]);
  });

  it('отвечает 409, если файл не передан', async () => {
    const res = await request(app.getHttpServer()).post('/admin/service-catalog/upload');

    expect(res.status).toBe(409);
    expect(res.body.message).toBe('Файл не загружен');
  });

  it('не принимает файлы больше 10 МБ и не оставляет временных файлов', async () => {
    const res = await request(app.getHttpServer())
      .post('/admin/service-catalog/upload')
      .attach('file', Buffer.alloc(10 * 1024 * 1024 + 1, 1), 'big.jpg');

    expect(res.status).toBe(413);
    expect(fs.existsSync(uploadsDir()) ? fs.readdirSync(uploadsDir()) : []).toEqual([]);
  });
});
