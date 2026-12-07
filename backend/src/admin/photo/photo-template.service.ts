import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { CreatePhotoTemplateDto } from './dto/create-photo-template.dto';
import { CreatePhotoTemplateFontDto } from './dto/create-photo-template-font.dto';
import { UpdatePhotoTemplateDto } from './dto/update-photo-template.dto';
import {
  buildPhotoTemplateAssetFilename,
  resolvePhotoTemplateAssetExt,
  savePhotoTemplateUpload,
  UNSUPPORTED_PHOTO_TEMPLATE_FILE_MESSAGE,
} from './storage/photo-template-upload.storage';

type PlainObject = Record<string, unknown>;

export interface PhotoTemplateRecord {
  id: string;
  name: string;
  document: PlainObject;
  isEnabled: boolean;
  isDefault: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface PhotoTemplateFontRecord {
  id: string;
  family: string;
  weight: number;
  style: 'normal' | 'italic';
  url: string;
  fileName: string;
  createdAt: string;
}

const TEMPLATE_ORDER: Prisma.PhotoTemplateOrderByWithRelationInput[] = [
  { sortOrder: 'asc' },
  { createdAt: 'asc' },
];

function isPlainObject(value: unknown): value is PlainObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

const invalidDocument = () => new BadRequestException('Некорректная структура шаблона');

/** Прежний формат (version 1): PNG-макет с прозрачным окном и списками зон — без них кадр не собрать. */
function assertLegacyDocument(document: PlainObject): void {
  const { image, photoWindow } = document;
  if (!isPlainObject(image) || typeof image.url !== 'string' || image.url === '') {
    throw invalidDocument();
  }
  if (
    !isFiniteNumber(image.width) ||
    image.width <= 0 ||
    !isFiniteNumber(image.height) ||
    image.height <= 0
  ) {
    throw invalidDocument();
  }

  if (
    !isPlainObject(photoWindow) ||
    !isFiniteNumber(photoWindow.x) ||
    !isFiniteNumber(photoWindow.y) ||
    !isFiniteNumber(photoWindow.width) ||
    !isFiniteNumber(photoWindow.height) ||
    photoWindow.width <= 0 ||
    photoWindow.height <= 0
  ) {
    throw invalidDocument();
  }

  for (const key of ['colorReplacements', 'fonts', 'zones']) {
    if (!Array.isArray(document[key])) throw invalidDocument();
  }
}

/** Формат слоёв (version 2): холст с положительными размерами и список слоёв снизу вверх. */
function assertLayeredDocument(document: PlainObject): void {
  const { canvas, layers } = document;
  if (
    !isPlainObject(canvas) ||
    !isFiniteNumber(canvas.width) ||
    canvas.width <= 0 ||
    !isFiniteNumber(canvas.height) ||
    canvas.height <= 0 ||
    !Array.isArray(layers)
  ) {
    throw invalidDocument();
  }
}

/**
 * Минимальная проверка документа шаблона. Подробную структуру ведёт и проверяет сам фронтенд:
 * version 2 — холст со слоями, остальное считается прежним конфигом PNG-макета.
 */
export function assertPhotoTemplateDocument(document: unknown): asserts document is PlainObject {
  if (!isPlainObject(document)) throw invalidDocument();
  if (document.version === 2) assertLayeredDocument(document);
  else assertLegacyDocument(document);
}

function toTemplateRecord(row: {
  id: string;
  name: string;
  document: unknown;
  isEnabled: boolean;
  isDefault: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}): PhotoTemplateRecord {
  return {
    id: row.id,
    name: row.name,
    // не-объект в базе возможен только после ручной правки — фронтенд покажет шаблон как повреждённый
    document: isPlainObject(row.document) ? row.document : {},
    isEnabled: row.isEnabled,
    isDefault: row.isDefault,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class PhotoTemplateService {
  constructor(private prisma: PrismaService) {}

  async list(): Promise<PhotoTemplateRecord[]> {
    const rows = await this.prisma.photoTemplate.findMany({ orderBy: TEMPLATE_ORDER });
    return rows.map(toTemplateRecord);
  }

  async create(dto: CreatePhotoTemplateDto): Promise<PhotoTemplateRecord> {
    assertPhotoTemplateDocument(dto.document);
    // первый шаблон библиотеки сразу становится основным — иначе форме объекта нечего подставлять
    const count = await this.prisma.photoTemplate.count();
    const row = await this.prisma.photoTemplate.create({
      data: {
        name: dto.name,
        document: dto.document as unknown as Prisma.InputJsonValue,
        isDefault: count === 0,
        sortOrder: count,
      },
    });
    return toTemplateRecord(row);
  }

  async update(id: string, dto: UpdatePhotoTemplateDto): Promise<PhotoTemplateRecord> {
    if (dto.document !== undefined) assertPhotoTemplateDocument(dto.document);
    await this.findOneOrThrow(id);
    const row = await this.prisma.photoTemplate.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.document !== undefined
          ? { document: dto.document as unknown as Prisma.InputJsonValue }
          : {}),
        ...(dto.isEnabled !== undefined ? { isEnabled: dto.isEnabled } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
      },
    });
    return toTemplateRecord(row);
  }

  /** Основной шаблон подставляется в форме объекта — поэтому он не может быть выключен. */
  async setDefault(id: string): Promise<PhotoTemplateRecord> {
    await this.findOneOrThrow(id);
    const [, row] = await this.prisma.$transaction([
      this.prisma.photoTemplate.updateMany({
        where: { isDefault: true, NOT: { id } },
        data: { isDefault: false },
      }),
      this.prisma.photoTemplate.update({
        where: { id },
        data: { isDefault: true, isEnabled: true },
      }),
    ]);
    return toTemplateRecord(row);
  }

  async remove(id: string): Promise<{ id: string }> {
    await this.findOneOrThrow(id);
    return this.prisma.$transaction(async (tx) => {
      await tx.photoTemplate.delete({ where: { id } });
      // основной может быть только один: им становится первый доступный из оставшихся
      const successor =
        (await tx.photoTemplate.findFirst({
          where: { isEnabled: true },
          orderBy: TEMPLATE_ORDER,
        })) ?? (await tx.photoTemplate.findFirst({ orderBy: TEMPLATE_ORDER }));
      if (successor && !successor.isDefault) {
        await tx.photoTemplate.update({ where: { id: successor.id }, data: { isDefault: true } });
      }
      return { id };
    });
  }

  async listFonts(): Promise<PhotoTemplateFontRecord[]> {
    const rows = await this.prisma.photoTemplateFont.findMany({
      orderBy: [{ family: 'asc' }, { weight: 'asc' }, { style: 'asc' }],
    });
    return rows.map((row) => ({
      id: row.id,
      family: row.family,
      weight: row.weight,
      style: row.style === 'italic' ? 'italic' : 'normal',
      url: row.url,
      fileName: row.fileName,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async addFont(dto: CreatePhotoTemplateFontDto): Promise<PhotoTemplateFontRecord> {
    const row = await this.prisma.photoTemplateFont.create({
      data: {
        family: dto.family,
        weight: dto.weight,
        style: dto.style,
        url: dto.url,
        fileName: dto.fileName,
      },
    });
    return {
      id: row.id,
      family: row.family,
      weight: row.weight,
      style: row.style === 'italic' ? 'italic' : 'normal',
      url: row.url,
      fileName: row.fileName,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async removeFont(id: string): Promise<{ id: string }> {
    const font = await this.prisma.photoTemplateFont.findUnique({ where: { id } });
    if (!font) throw new NotFoundException('Шрифт не найден');
    await this.prisma.photoTemplateFont.delete({ where: { id } });
    return { id };
  }

  /** Сам PNG-макет, картинка слоя или файл шрифта. */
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

  private async findOneOrThrow(id: string) {
    const row = await this.prisma.photoTemplate.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Шаблон не найден');
    return row;
  }
}
