import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  buildPhotoTemplateAssetFilename,
  resolvePhotoTemplateAssetExt,
  savePhotoTemplateUpload,
  UNSUPPORTED_PHOTO_TEMPLATE_FILE_MESSAGE,
} from './storage/photo-template-upload.storage';

type PlainObject = Record<string, unknown>;

function isPlainObject(value: unknown): value is PlainObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Минимальная проверка формы конфига шаблона: без макета, окна под фото и списков зон
 * фронтенд не сможет собрать кадр. Подробную структуру зон ведёт и проверяет сам фронтенд.
 */
export function assertPhotoTemplateConfig(config: unknown): asserts config is PlainObject {
  const invalid = () => new BadRequestException('Некорректная структура шаблона');
  if (!isPlainObject(config)) throw invalid();

  const { image, photoWindow } = config;
  if (!isPlainObject(image) || typeof image.url !== 'string' || image.url === '') throw invalid();
  if (!isFiniteNumber(image.width) || image.width <= 0) throw invalid();
  if (!isFiniteNumber(image.height) || image.height <= 0) throw invalid();

  if (
    !isPlainObject(photoWindow) ||
    !isFiniteNumber(photoWindow.x) ||
    !isFiniteNumber(photoWindow.y) ||
    !isFiniteNumber(photoWindow.width) ||
    !isFiniteNumber(photoWindow.height) ||
    photoWindow.width <= 0 ||
    photoWindow.height <= 0
  ) {
    throw invalid();
  }

  for (const key of ['colorReplacements', 'fonts', 'zones']) {
    if (!Array.isArray(config[key])) throw invalid();
  }
}

@Injectable()
export class PhotoTemplateService {
  constructor(private prisma: PrismaService) {}

  /** Строки может не быть — тогда фронтенд показывает преднастроенный макет. */
  async getConfig(): Promise<{ config: PlainObject | null; updatedAt: string | null }> {
    const row = await this.prisma.photoTemplateSettings.findUnique({
      where: { id: 'main' },
    });
    if (!row) return { config: null, updatedAt: null };
    return {
      config: isPlainObject(row.config) ? row.config : null,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async saveConfig(config: unknown): Promise<{ config: PlainObject; updatedAt: string }> {
    assertPhotoTemplateConfig(config);
    const value = config as unknown as Prisma.InputJsonValue;
    const row = await this.prisma.photoTemplateSettings.upsert({
      where: { id: 'main' },
      update: { config: value },
      create: { id: 'main', config: value },
    });
    return {
      config: isPlainObject(row.config) ? row.config : config,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  /** Сам PNG-макет, картинка зоны или файл шрифта. */
  async uploadAsset(file: Express.Multer.File): Promise<{ url: string }> {
    if (!file?.path) {
      throw new ConflictException('Файл не загружен');
    }
    const ext = resolvePhotoTemplateAssetExt(file.originalname, file.mimetype);
    if (!ext) {
      throw new BadRequestException(UNSUPPORTED_PHOTO_TEMPLATE_FILE_MESSAGE);
    }
    return { url: await savePhotoTemplateUpload(file.path, buildPhotoTemplateAssetFilename(ext)) };
  }
}
