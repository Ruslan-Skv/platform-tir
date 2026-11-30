import { Request, Response, NextFunction } from 'express';
import * as fs from 'fs';
import * as path from 'path';
import sharp from 'sharp';

/**
 * On-the-fly WebP-превью для фотогалереи: `/uploads/photo/xxx.jpg?w=640`.
 *
 * Оригиналы фото — несжатые снимки с телефона по несколько МБ; фронту в сетках
 * нужны маленькие превью, иначе страница весит сотни МБ и главный поток браузера
 * занят декодированием мегапиксельных JPEG (рывки скролла, фризы анимаций).
 *
 * Вариант кэшируется на диск рядом с загрузками (каталог с точкой — express.static
 * его не отдаёт), а браузером — на год: имя варианта включает mtime оригинала,
 * при замене файла превью перегенерируется. Запросы без `?w=` и любые ошибки
 * уходят в обычную статику (оригинал).
 */

/** Секция загрузок, для которой включён ресайз (фотогалерея «Наши работы»). */
const RESIZABLE_PREFIX = '/uploads/photo/';
/** Корневой сегмент статики загрузок — отрезаем его перед join с каталогом uploads/. */
const UPLOADS_URL_PREFIX = '/uploads';
/** Качество WebP-превью. */
const WEBP_QUALITY = 75;
/** Ресайз тяжёлый: без лимита первый заход на страницу запустит десятки операций разом. */
const MAX_CONCURRENT_RESIZES = 4;
/** Допустимый диапазон ширины запрашиваемого варианта, px. */
const MIN_WIDTH = 16;
const MAX_WIDTH = 2048;
/** Расширения, которые умеет читать sharp; gif пропускаем — ресайз сломает анимацию. */
const RESIZABLE_EXT = /\.(jpe?g|png|webp|avif)$/i;

/** Простой семафор параллельных sharp-операций. */
let activeResizes = 0;
const resizeQueue: (() => void)[] = [];

async function withResizeSlot<T>(task: () => Promise<T>): Promise<T> {
  if (activeResizes >= MAX_CONCURRENT_RESIZES) {
    await new Promise<void>((resolve) => resizeQueue.push(resolve));
  }
  activeResizes += 1;
  try {
    return await task();
  } finally {
    activeResizes -= 1;
    resizeQueue.shift()?.();
  }
}

export function uploadImageResizeMiddleware(req: Request, res: Response, next: NextFunction): void {
  handle(req, res, next).catch(() => next(/* fallback: оригинал через статику */));
}

async function handle(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  if (!req.path.startsWith(RESIZABLE_PREFIX)) return next();

  // невалидная ширина — игнорируем параметр, отдаём оригинал
  const width = Number.parseInt(String(req.query.w ?? ''), 10);
  if (!Number.isInteger(width) || width < MIN_WIDTH || width > MAX_WIDTH) return next();

  const fileName = path.posix.basename(req.path);
  if (!RESIZABLE_EXT.test(fileName)) return next();

  // защита от path traversal: после resolve путь обязан остаться внутри uploads/
  const uploadsRoot = path.resolve(process.cwd(), 'uploads');
  const sourcePath = path.resolve(uploadsRoot, `.${req.path.slice(UPLOADS_URL_PREFIX.length)}`);
  if (!sourcePath.startsWith(uploadsRoot + path.sep)) return next();

  const stat = await fs.promises.stat(sourcePath).catch(() => null);
  if (!stat?.isFile()) return next();

  // mtime в имени: заменили оригинал — перегенерируется вариант
  const variantsDir = path.join(uploadsRoot, '.variants', 'photo');
  const variantPath = path.join(
    variantsDir,
    `${fileName}.${width}w.${Math.round(stat.mtimeMs)}.webp`,
  );

  if (!fs.existsSync(variantPath)) {
    await fs.promises.mkdir(variantsDir, { recursive: true });
    await withResizeSlot(async () => {
      if (fs.existsSync(variantPath)) return;
      // во временный файл: параллельные запросы одного варианта не портят друг друга
      const tmpPath = `${variantPath}.${process.pid}-${Date.now()}.tmp`;
      await sharp(sourcePath)
        .rotate() // EXIF-ориентация снимка с телефона
        .resize({ width, height: width, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: WEBP_QUALITY })
        .toFile(tmpPath);
      await fs.promises.rename(tmpPath, variantPath);
    });
  }

  // год без ревалидации: контент варианта для данного URL+оригинала не меняется
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(variantPath, {
    dotfiles: 'allow', // каталог .variants
    cacheControl: false, // свой Cache-Control выше
    acceptRanges: false,
  });
}
