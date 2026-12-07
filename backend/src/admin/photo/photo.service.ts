import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import * as path from 'path';
import * as fs from 'fs';
import { extname } from 'path';
import { PrismaService } from '../../database/prisma.service';
import { CreatePhotoCategoryDto } from './dto/create-photo-category.dto';
import { CreatePhotoProjectDto } from './dto/create-photo-project.dto';
import { UpdatePhotoProjectDto } from './dto/update-photo-project.dto';
import { CreatePhotoDto } from './dto/create-photo.dto';
import { CreatePhotoBatchItemDto } from './dto/create-photos-batch.dto';
import { UpdatePhotoDto } from './dto/update-photo.dto';
import {
  buildFramedPhotoFilenames,
  ensurePhotoUploadsDir,
  framedPhotoPathFromUrl,
} from './storage/photo-framed-upload.storage';
import { Prisma } from '@prisma/client';
import { uploadsBaseUrl } from '../../common/utils/uploads-url';

/** `framing` приходит из multipart строкой JSON; структура — на совести фронтенда, здесь проверяем только «это объект». */
function parseFraming(raw: string | undefined): void {
  if (raw == null || raw === '') return;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new BadRequestException('Параметры кадра (framing) — некорректный JSON');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new BadRequestException('Параметры кадра (framing) должны быть объектом');
  }
}

@Injectable()
export class PhotoService {
  constructor(private prisma: PrismaService) {}

  // Categories
  async createCategory(dto: CreatePhotoCategoryDto) {
    const existing = await this.prisma.photoCategory.findUnique({
      where: { slug: dto.slug },
    });
    if (existing) {
      throw new ConflictException(`Категория с slug "${dto.slug}" уже существует`);
    }
    return this.prisma.photoCategory.create({
      data: {
        name: dto.name,
        slug: dto.slug,
        description: dto.description,
        image: dto.image,
        order: dto.order ?? 0,
      },
    });
  }

  async findAllCategories() {
    return this.prisma.photoCategory.findMany({
      include: {
        _count: { select: { projects: true } },
      },
      orderBy: { order: 'asc' },
    });
  }

  async findCategoryBySlug(slug: string) {
    const cat = await this.prisma.photoCategory.findUnique({
      where: { slug },
      include: { _count: { select: { projects: true } } },
    });
    if (!cat) {
      throw new NotFoundException(`Категория "${slug}" не найдена`);
    }
    return cat;
  }

  async updateCategory(id: string, data: Partial<CreatePhotoCategoryDto>) {
    await this.findCategoryById(id);
    if (data.slug) {
      const existing = await this.prisma.photoCategory.findFirst({
        where: { slug: data.slug, id: { not: id } },
      });
      if (existing) {
        throw new ConflictException(`Категория с slug "${data.slug}" уже существует`);
      }
    }
    return this.prisma.photoCategory.update({
      where: { id },
      data,
    });
  }

  async removeCategory(id: string) {
    await this.findCategoryById(id);
    return this.prisma.photoCategory.delete({
      where: { id },
    });
  }

  async findOneCategory(id: string) {
    const cat = await this.prisma.photoCategory.findUnique({
      where: { id },
      include: { _count: { select: { projects: true } } },
    });
    if (!cat) {
      throw new NotFoundException(`Категория не найдена`);
    }
    return cat;
  }

  private async findCategoryById(id: string) {
    const cat = await this.prisma.photoCategory.findUnique({
      where: { id },
    });
    if (!cat) {
      throw new NotFoundException(`Категория не найдена`);
    }
    return cat;
  }

  // Projects
  async createProject(dto: CreatePhotoProjectDto) {
    await this.findCategoryById(dto.categoryId);
    const desktop = dto.displayMode ?? 'grid';
    return this.prisma.photoProject.create({
      data: {
        categoryId: dto.categoryId,
        title: dto.title,
        description: dto.description,
        displayMode: desktop,
        displayModeMobile: dto.displayModeMobile ?? desktop,
        sortOrder: dto.sortOrder ?? 0,
        ...(dto.publishedAt != null && dto.publishedAt !== ''
          ? { publishedAt: new Date(dto.publishedAt) }
          : {}),
      },
      include: {
        category: { select: { id: true, name: true, slug: true } },
        photos: true,
      },
    });
  }

  async findAllProjects(params?: {
    categoryId?: string;
    categorySlug?: string;
    categorySlugs?: string[];
    page?: number;
    limit?: number;
  }) {
    const { categoryId, categorySlug, categorySlugs, page = 1, limit = 20 } = params ?? {};
    const skip = (page - 1) * limit;

    const slugList: string[] =
      categorySlugs && categorySlugs.length > 0
        ? categorySlugs
        : categorySlug
          ? [categorySlug]
          : [];

    const where: Prisma.PhotoProjectWhereInput = {};
    if (categoryId) {
      where.categoryId = categoryId;
    } else if (slugList.length > 0) {
      where.category = { slug: { in: slugList } };
    }

    const [projects, total] = await Promise.all([
      this.prisma.photoProject.findMany({
        where,
        include: {
          category: { select: { id: true, name: true, slug: true } },
          photos: { orderBy: { sortOrder: 'asc' } },
        },
        orderBy: [{ sortOrder: 'asc' }, { publishedAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.photoProject.count({ where }),
    ]);

    return {
      data: projects,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOneProject(id: string) {
    const project = await this.prisma.photoProject.findUnique({
      where: { id },
      include: {
        category: { select: { id: true, name: true, slug: true } },
        photos: { orderBy: { sortOrder: 'asc' } },
      },
    });
    if (!project) {
      throw new NotFoundException('Проект не найден');
    }
    return project;
  }

  async updateProject(id: string, dto: UpdatePhotoProjectDto) {
    await this.findOneProject(id);
    if (dto.categoryId) {
      await this.findCategoryById(dto.categoryId);
    }
    const { publishedAt, ...rest } = dto;
    return this.prisma.photoProject.update({
      where: { id },
      data: {
        ...rest,
        ...(publishedAt !== undefined ? { publishedAt: new Date(publishedAt) } : {}),
      },
      include: {
        category: { select: { id: true, name: true, slug: true } },
        photos: { orderBy: { sortOrder: 'asc' } },
      },
    });
  }

  async removeProject(id: string) {
    await this.findOneProject(id);
    return this.prisma.photoProject.delete({
      where: { id },
    });
  }

  // Photos
  async createPhoto(dto: CreatePhotoDto) {
    await this.findOneProject(dto.projectId);
    return this.prisma.photo.create({
      data: {
        projectId: dto.projectId,
        imageUrl: dto.imageUrl,
        originalImageUrl: dto.originalImageUrl,
        framing: dto.framing as Prisma.InputJsonValue | undefined,
        templateId: dto.templateId,
        sortOrder: dto.sortOrder ?? 0,
      },
      include: {
        project: {
          include: {
            category: { select: { id: true, name: true, slug: true } },
          },
        },
      },
    });
  }

  async createPhotos(projectId: string, items: CreatePhotoBatchItemDto[]) {
    await this.findOneProject(projectId);
    const count = await this.prisma.photo.count({ where: { projectId } });
    const photos = await this.prisma.$transaction(
      items.map((item, i) =>
        this.prisma.photo.create({
          data: {
            projectId,
            imageUrl: item.imageUrl,
            originalImageUrl: item.originalImageUrl,
            framing: item.framing as Prisma.InputJsonValue | undefined,
            templateId: item.templateId,
            sortOrder: count + i,
          },
        }),
      ),
    );
    return photos;
  }

  async findAllPhotos(params?: { projectId?: string; page?: number; limit?: number }) {
    const { projectId, page = 1, limit = 50 } = params ?? {};
    const skip = (page - 1) * limit;

    const where: Prisma.PhotoWhereInput = {};
    if (projectId) where.projectId = projectId;

    const [photos, total] = await Promise.all([
      this.prisma.photo.findMany({
        where,
        include: {
          project: {
            include: {
              category: { select: { id: true, name: true, slug: true } },
            },
          },
        },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.photo.count({ where }),
    ]);

    return {
      data: photos,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOnePhoto(id: string) {
    const photo = await this.prisma.photo.findUnique({
      where: { id },
      include: {
        project: {
          include: {
            category: { select: { id: true, name: true, slug: true } },
          },
        },
      },
    });
    if (!photo) {
      throw new NotFoundException('Фото не найдено');
    }
    return photo;
  }

  async updatePhoto(id: string, dto: UpdatePhotoDto) {
    const current = await this.findOnePhoto(id);
    if (dto.projectId) {
      await this.findOneProject(dto.projectId);
    }
    const { framing, ...rest } = dto;
    const updated = await this.prisma.photo.update({
      where: { id },
      data: { ...rest, ...(framing ? { framing: framing as Prisma.InputJsonValue } : {}) },
      include: {
        project: {
          include: {
            category: { select: { id: true, name: true, slug: true } },
          },
        },
      },
    });
    // кадр пересобрали под новым именем (URL закэширован надолго) — прежний файл убираем
    if (dto.imageUrl && dto.imageUrl !== current.imageUrl) {
      await this.removeSupersededFramedFile(current.imageUrl);
    }
    return updated;
  }

  /**
   * Удаляет прежний кадр после пересборки — только если на него уже не ссылается ни одно фото:
   * адрес приходит от клиента, поэтому имя сверяется с шаблоном кадра из загрузки с рамкой.
   */
  private async removeSupersededFramedFile(replaceUrl: string | null | undefined): Promise<void> {
    const uploadsDir = ensurePhotoUploadsDir();
    const filePath = framedPhotoPathFromUrl(replaceUrl, uploadsDir);
    if (!filePath) return;
    const suffix = `/uploads/photo/${path.basename(filePath)}`;
    const used = await this.prisma.photo.count({
      where: {
        OR: [{ imageUrl: { endsWith: suffix } }, { originalImageUrl: { endsWith: suffix } }],
      },
    });
    if (used > 0) return;
    try {
      fs.rmSync(filePath, { force: true });
    } catch {
      // файл занят другим процессом — оставшийся на диске кадр ничему не мешает
    }
  }

  async removePhoto(id: string) {
    await this.findOnePhoto(id);
    return this.prisma.photo.delete({
      where: { id },
    });
  }

  // Public
  async getPublicCategories() {
    return this.prisma.photoCategory.findMany({
      include: {
        _count: { select: { projects: true } },
      },
      orderBy: { order: 'asc' },
    });
  }

  async getPublicProjects(categorySlug?: string, categoriesCsv?: string, page = 1, limit = 12) {
    const fromCsv = categoriesCsv
      ? categoriesCsv
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    const categorySlugs = fromCsv.length > 0 ? fromCsv : categorySlug ? [categorySlug] : undefined;
    return this.findAllProjects({
      categorySlugs,
      page,
      limit,
    });
  }

  async uploadImage(file: Express.Multer.File, baseUrl: string): Promise<{ imageUrl: string }> {
    if (!file?.path) {
      throw new ConflictException('Файл не загружен');
    }
    const uploadsDir = path.join(process.cwd(), 'uploads', 'photo');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
    const ext = extname(file.originalname) || '.jpg';
    const filename = `photo-${Date.now()}${ext}`;
    const destPath = path.join(uploadsDir, filename);
    fs.renameSync(file.path, destPath);
    const imageUrl = `/uploads/photo/${filename}`;
    const prefix = uploadsBaseUrl(baseUrl);
    return { imageUrl: `${prefix}${imageUrl}` };
  }

  /**
   * Фото в рамке шаблона: готовый кадр собирает браузер (Canvas), сюда приходят он и оригинал снимка.
   * Оригинал сохраняется рядом — по нему кадр можно подогнать повторно.
   * replaceUrl — прежний кадр этого же фото, когда оно ещё не записано в базе; файл удаляется.
   */
  async uploadFramedImage(
    framed: Express.Multer.File | undefined,
    original: Express.Multer.File | undefined,
    framingRaw: string | undefined,
    baseUrl: string,
    replaceUrl?: string | null,
  ): Promise<{ imageUrl: string; originalImageUrl: string | null }> {
    if (!framed?.path) {
      // оригинал мог приехать без кадра — его временный файл тоже не оставляем
      if (original?.path) fs.rmSync(original.path, { force: true });
      throw new ConflictException('Файл не загружен');
    }
    const uploadsDir = ensurePhotoUploadsDir();
    const names = buildFramedPhotoFilenames(framed.originalname, original?.originalname);
    const saved: string[] = [];
    // всё, что может упасть после того, как multer записал временные файлы, — внутри try:
    // отклонённый запрос не должен оставлять ни «темпов», ни половины пары
    try {
      parseFraming(framingRaw);
      fs.renameSync(framed.path, path.join(uploadsDir, names.framed));
      saved.push(names.framed);
      if (original?.path && names.original) {
        fs.renameSync(original.path, path.join(uploadsDir, names.original));
        saved.push(names.original);
      }
    } catch (error) {
      for (const name of saved) fs.rmSync(path.join(uploadsDir, name), { force: true });
      for (const temp of [framed?.path, original?.path]) {
        if (temp) fs.rmSync(temp, { force: true });
      }
      throw error;
    }

    if (replaceUrl) await this.removeSupersededFramedFile(replaceUrl);

    const prefix = uploadsBaseUrl(baseUrl);
    return {
      imageUrl: `${prefix}/uploads/photo/${names.framed}`,
      originalImageUrl: names.original ? `${prefix}/uploads/photo/${names.original}` : null,
    };
  }
}
