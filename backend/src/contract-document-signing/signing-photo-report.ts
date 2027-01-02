import { BadRequestException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import sharp from 'sharp';

import type { SigningStage } from './stage/signing-stage';

/**
 * Фотоотчёт к акту в сессии ЭП (цифровая приёмка): снимки выполненных работ,
 * которые заказчик видит на странице подписания рядом с актом сдачи-приёмки.
 */
export type SigningPhotoReportItem = {
  fileUrl: string;
  fileName: string;
};

export const SIGNING_PHOTO_REPORT_LIMITS = {
  maxFiles: 12,
  /** Лимит входящего файла (до нормализации): снимки с телефона бывают крупными. */
  maxFileSizeBytes: 15 * 1024 * 1024,
  /** Сторона сохраняемого снимка: хватает для просмотра с телефона и печати в акте. */
  maxSide: 2048,
  quality: 85,
} as const;

const PHOTO_URL_PREFIX = '/uploads/photo/signing/';
/** Каталог внутри uploads/photo — на него действует ресайз-превью `?w=` для миниатюр. */
const PHOTO_DIR_SEGMENTS = ['uploads', 'photo', 'signing'];

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Фотоотчёт имеет смысл только для актов (начало работ, сдача-приёмки). */
export function signingStageAllowsPhotoReport(stage: SigningStage): boolean {
  return stage === 'ACT_ACCEPTANCE' || stage === 'ACT_START';
}

/** Тип изображения по сигнатуре содержимого — mimetype от клиента не доверяем. */
export function detectImageType(buffer: Buffer): 'jpeg' | 'png' | 'webp' | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpeg';
  }
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG_SIGNATURE)) return 'png';
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

/** Проверка до записи файлов на диск: число, размер и реальный формат. */
export function validateSigningPhotoFiles(files: Express.Multer.File[]): void {
  const { maxFiles, maxFileSizeBytes } = SIGNING_PHOTO_REPORT_LIMITS;
  if (files.length > maxFiles) {
    throw new BadRequestException(`К акту можно прикрепить не более ${maxFiles} фотографий`);
  }
  for (const file of files) {
    const label = `«${safePhotoName(file.originalname) || 'файл'}»`;
    if (!file.buffer?.length) throw new BadRequestException(`Файл ${label} пуст`);
    if (file.buffer.length > maxFileSizeBytes) {
      throw new BadRequestException(`Файл ${label} больше 15 МБ`);
    }
    if (!detectImageType(file.buffer)) {
      throw new BadRequestException(`Файл ${label} — не JPEG, PNG или WebP`);
    }
  }
}

/** Имя файла без каталога и служебных символов — только для подписи к снимку. */
export function safePhotoName(name: string | undefined | null): string {
  return String(name ?? '')
    .replace(/\\/g, '/')
    .split('/')
    .pop()!
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 200);
}

/**
 * Нормализация снимка: EXIF-поворот применяется, EXIF (включая геолокацию) убирается,
 * сторона — не длиннее maxSide, единый JPEG.
 */
export async function normalizeSigningPhoto(buffer: Buffer): Promise<Buffer> {
  const { maxSide, quality } = SIGNING_PHOTO_REPORT_LIMITS;
  return sharp(buffer)
    .rotate()
    .resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality })
    .toBuffer();
}

export function signingPhotoReportDir(): string {
  const dir = path.join(process.cwd(), ...PHOTO_DIR_SEGMENTS);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Сохраняет фотоотчёт (после validateSigningPhotoFiles) и возвращает метаданные снимков. */
export async function persistSigningPhotoReport(
  packageId: string,
  files: Express.Multer.File[],
  options: { dir?: string; normalize?: (buffer: Buffer) => Promise<Buffer> } = {},
): Promise<SigningPhotoReportItem[]> {
  validateSigningPhotoFiles(files);
  if (!files.length) return [];
  const dir = options.dir ?? signingPhotoReportDir();
  const stamp = Date.now();
  const normalize = options.normalize ?? normalizeSigningPhoto;
  const out: SigningPhotoReportItem[] = [];
  for (let i = 0; i < files.length; i++) {
    const file = files[i]!;
    const content = await normalize(file.buffer);
    const filename = `${packageId}_${stamp}_${i}.jpg`;
    fs.writeFileSync(path.join(dir, filename), content);
    out.push({
      fileUrl: `${PHOTO_URL_PREFIX}${filename}`,
      fileName: safePhotoName(file.originalname) || `photo-${i + 1}.jpg`,
    });
  }
  return out;
}

/** Фотоотчёт из JSON сессии: битые и чужие записи отбрасываем. */
export function normalizeSigningPhotoReport(value: unknown): SigningPhotoReportItem[] {
  if (!Array.isArray(value)) return [];
  const out: SigningPhotoReportItem[] = [];
  for (const item of value) {
    if (out.length >= SIGNING_PHOTO_REPORT_LIMITS.maxFiles) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const fileUrl = String((item as { fileUrl?: unknown }).fileUrl ?? '').trim();
    if (!fileUrl.startsWith(`${PHOTO_URL_PREFIX}`)) continue;
    out.push({
      fileUrl: fileUrl.slice(0, 320),
      fileName: safePhotoName(String((item as { fileName?: unknown }).fileName ?? '')) || 'Фото',
    });
  }
  return out;
}
