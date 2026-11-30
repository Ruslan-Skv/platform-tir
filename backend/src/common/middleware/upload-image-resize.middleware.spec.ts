import express from 'express';
import * as fs from 'fs';
import * as path from 'path';
import request from 'supertest';
import sharp from 'sharp';
import { uploadImageResizeMiddleware } from './upload-image-resize.middleware';

/** Интеграционная проверка middleware на реальном express-приложении.
 *  Тестовый файл создаём в настоящем uploads/photo (middleware работает от process.cwd())
 *  с уникальным именем и убираем за собой вместе с вариантом. */
describe('uploadImageResizeMiddleware', () => {
  const uploadsRoot = path.resolve(process.cwd(), 'uploads');
  const photoDir = path.join(uploadsRoot, 'photo');
  const variantsDir = path.join(uploadsRoot, '.variants', 'photo');
  const testFile = `resize-spec-${process.pid}-${Date.now()}.jpg`;

  let app: express.Express;

  beforeAll(async () => {
    fs.mkdirSync(photoDir, { recursive: true });
    // «снимок» 1600x1200, как уменьшенный оригинал с телефона
    await sharp({
      create: { width: 1600, height: 1200, channels: 3, background: '#3c6ff0' },
    })
      .jpeg({ quality: 95 })
      .toFile(path.join(photoDir, testFile));

    app = express();
    app.use(uploadImageResizeMiddleware);
    app.use('/uploads', express.static(uploadsRoot));
  });

  afterAll(() => {
    fs.rmSync(path.join(photoDir, testFile), { force: true });
    if (fs.existsSync(variantsDir)) {
      for (const f of fs.readdirSync(variantsDir)) {
        if (f.startsWith(testFile)) fs.rmSync(path.join(variantsDir, f), { force: true });
      }
    }
  });

  it('?w=640 отдаёт WebP нужной ширины с долгим кэшем', async () => {
    const res = await request(app).get(`/uploads/photo/${testFile}?w=640`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/webp');
    expect(res.headers['cache-control']).toContain('max-age=31536000');
    expect(res.headers['cache-control']).toContain('immutable');
    const meta = await sharp(res.body).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(640);
    expect(meta.height).toBe(480);
  });

  it('повторный запрос отдаёт тот же вариант из дискового кэша', async () => {
    const first = await request(app).get(`/uploads/photo/${testFile}?w=320`);
    expect(first.status).toBe(200);
    const variantCreated = fs
      .readdirSync(variantsDir)
      .some((f) => f.startsWith(testFile) && f.includes('.320w.'));
    expect(variantCreated).toBe(true);

    const second = await request(app).get(`/uploads/photo/${testFile}?w=320`);
    expect(second.status).toBe(200);
    expect(Buffer.isBuffer(second.body)).toBe(true);
    expect(second.body.equals(first.body)).toBe(true);
  });

  it('без ?w отдаёт оригинал как есть', async () => {
    const res = await request(app).get(`/uploads/photo/${testFile}`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    const meta = await sharp(res.body).metadata();
    expect(meta.width).toBe(1600);
  });

  it('некорректная ширина игнорируется — отдаётся оригинал', async () => {
    for (const w of ['abc', '0', '8', '99999']) {
      const res = await request(app).get(`/uploads/photo/${testFile}?w=${w}`);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('image/jpeg');
    }
  });

  it('path traversal не выходит за пределы uploads', async () => {
    const res = await request(app).get('/uploads/photo/../../package.json?w=640');
    expect([403, 404]).toContain(res.status);
  });

  it('несуществующий файл — 404', async () => {
    const res = await request(app).get(`/uploads/photo/no-such-${Date.now()}.jpg?w=640`);
    expect(res.status).toBe(404);
  });

  it('gif без ресайза отдаётся оригиналом (анимация)', async () => {
    const gifFile = `resize-spec-${process.pid}-${Date.now()}.gif`;
    await sharp({
      create: { width: 64, height: 48, channels: 3, background: '#0f0' },
    })
      .gif()
      .toFile(path.join(photoDir, gifFile));
    try {
      const res = await request(app).get(`/uploads/photo/${gifFile}?w=32`);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('image/gif');
    } finally {
      fs.rmSync(path.join(photoDir, gifFile), { force: true });
    }
  });
});
