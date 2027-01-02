import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { uploadsBaseUrl } from '../common/utils/uploads-url';
import { prepositionalCity } from '../common/utils/prepositional-city';
import * as path from 'path';
import * as fs from 'fs';
import { CompanyProfileService } from '../company-profile/company-profile.service';

const UPLOADS_DIR = path.join(process.cwd(), 'uploads', 'hero');

export type HeroSlideShowMode = 'auto' | 'manual' | 'static' | 'dissolve' | 'fade';

export interface HeroData {
  block: {
    titleMain: string;
    titleAccent: string;
    subtitle: string;
    slideShowMode: HeroSlideShowMode;
    slideGap: number;
  };
  slides: { id: string; imageUrl: string; sortOrder: number }[];
  features: { id: string; icon: string; title: string; sortOrder: number }[];
}

@Injectable()
export class HeroService {
  constructor(
    private prisma: PrismaService,
    private readonly companyProfile: CompanyProfileService,
  ) {}

  /** Акцент заголовка — город компании из профиля в предложном падеже («в Мурманске»). */
  private async defaultTitleAccent(): Promise<string> {
    const { city } = await this.companyProfile.getEffective();
    return prepositionalCity(city);
  }

  async getHeroData(baseUrl?: string): Promise<HeroData> {
    const [block, slides, features] = await Promise.all([
      this.prisma.heroBlock.findFirst({ where: { id: 'main' } }),
      this.prisma.heroSlide.findMany({ orderBy: { sortOrder: 'asc' } }),
      this.prisma.heroFeature.findMany({ orderBy: { sortOrder: 'asc' } }),
    ]);

    const prefix = uploadsBaseUrl(baseUrl);
    const defaultTitleAccent = await this.defaultTitleAccent();

    const rawMode = block?.slideShowMode;
    const slideShowMode: HeroSlideShowMode =
      rawMode === 'manual' || rawMode === 'static' || rawMode === 'dissolve' || rawMode === 'fade'
        ? rawMode
        : 'auto';

    const slideGap = block?.slideGap ?? 16;

    return {
      block: block
        ? {
            titleMain: block.titleMain,
            titleAccent: block.titleAccent,
            subtitle: block.subtitle,
            slideShowMode,
            slideGap,
          }
        : {
            titleMain: '',
            titleAccent: defaultTitleAccent,
            subtitle: '',
            slideShowMode: 'auto' as HeroSlideShowMode,
            slideGap: 16,
          },
      slides: slides.map((s) => ({
        id: s.id,
        imageUrl: s.imageUrl.startsWith('http') ? s.imageUrl : `${prefix}${s.imageUrl}`,
        sortOrder: s.sortOrder,
      })),
      features: features.map((f) => ({
        id: f.id,
        icon:
          f.icon.startsWith('http') || !f.icon.startsWith('/')
            ? f.icon
            : prefix
              ? `${prefix}${f.icon}`
              : f.icon,
        title: f.title,
        sortOrder: f.sortOrder,
      })),
    };
  }

  async updateBlock(data: {
    titleMain?: string;
    titleAccent?: string;
    subtitle?: string;
    slideShowMode?: HeroSlideShowMode;
    slideGap?: number;
  }) {
    return this.prisma.heroBlock.upsert({
      where: { id: 'main' },
      create: {
        id: 'main',
        titleMain: data.titleMain ?? '',
        titleAccent: data.titleAccent ?? (await this.defaultTitleAccent()),
        subtitle: data.subtitle ?? '',
        slideShowMode: data.slideShowMode ?? 'auto',
        slideGap: data.slideGap ?? 16,
      },
      update: {
        ...(data.titleMain !== undefined && { titleMain: data.titleMain }),
        ...(data.titleAccent !== undefined && { titleAccent: data.titleAccent }),
        ...(data.subtitle !== undefined && { subtitle: data.subtitle }),
        ...(data.slideShowMode !== undefined && { slideShowMode: data.slideShowMode }),
        ...(data.slideGap !== undefined && { slideGap: data.slideGap }),
      },
    });
  }

  async uploadSlide(
    file: Express.Multer.File,
    baseUrl: string,
  ): Promise<{ id: string; imageUrl: string; sortOrder: number }> {
    if (!file?.path) {
      throw new BadRequestException('Файл не загружен');
    }
    const count = await this.prisma.heroSlide.count();
    const ext = path.extname(file.originalname) || '.jpg';
    const filename = `hero-${Date.now()}${ext}`;
    const destPath = path.join(UPLOADS_DIR, filename);
    if (!fs.existsSync(UPLOADS_DIR)) {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    }
    fs.renameSync(file.path, destPath);
    const imageUrl = `/uploads/hero/${filename}`;
    const slide = await this.prisma.heroSlide.create({
      data: { imageUrl, sortOrder: count },
    });
    const prefix = uploadsBaseUrl(baseUrl);
    return {
      id: slide.id,
      imageUrl: `${prefix}${imageUrl}`,
      sortOrder: slide.sortOrder,
    };
  }

  async deleteSlide(id: string) {
    const slide = await this.prisma.heroSlide.findUnique({ where: { id } });
    if (!slide) {
      throw new NotFoundException('Слайд не найден');
    }
    const baseDir = path.resolve(process.cwd(), 'uploads', 'hero');
    const filePath = path.resolve(
      process.cwd(),
      slide.imageUrl.replace(/^\//, '').replace(/^\\/, ''),
    );
    if (
      (filePath.startsWith(baseDir + path.sep) || filePath === baseDir) &&
      fs.existsSync(filePath)
    ) {
      fs.unlinkSync(filePath);
    }
    await this.prisma.heroSlide.delete({ where: { id } });
    return { success: true };
  }

  async reorderSlides(ids: string[]) {
    await this.prisma.$transaction(
      ids.map((id, index) =>
        this.prisma.heroSlide.update({
          where: { id },
          data: { sortOrder: index },
        }),
      ),
    );
    return this.prisma.heroSlide.findMany({ orderBy: { sortOrder: 'asc' } });
  }

  async uploadFeatureIcon(file: Express.Multer.File, baseUrl: string): Promise<{ icon: string }> {
    if (!file?.path) {
      throw new BadRequestException('Файл не загружен');
    }
    const filename = path.basename(file.path);
    const iconUrl = `/uploads/hero/icons/${filename}`;
    const prefix = uploadsBaseUrl(baseUrl);
    return { icon: `${prefix}${iconUrl}` };
  }

  async createFeature(data: { icon: string; title: string }) {
    const count = await this.prisma.heroFeature.count();
    return this.prisma.heroFeature.create({
      data: { icon: data.icon, title: data.title, sortOrder: count },
    });
  }

  async updateFeature(id: string, data: { icon?: string; title?: string; sortOrder?: number }) {
    const feature = await this.prisma.heroFeature.findUnique({ where: { id } });
    if (!feature) {
      throw new NotFoundException('Преимущество не найдено');
    }
    return this.prisma.heroFeature.update({
      where: { id },
      data: {
        ...(data.icon !== undefined && { icon: data.icon }),
        ...(data.title !== undefined && { title: data.title }),
        ...(data.sortOrder !== undefined && { sortOrder: data.sortOrder }),
      },
    });
  }

  async deleteFeature(id: string) {
    const feature = await this.prisma.heroFeature.findUnique({ where: { id } });
    if (!feature) {
      throw new NotFoundException('Преимущество не найдено');
    }
    await this.prisma.heroFeature.delete({ where: { id } });
    return { success: true };
  }

  async reorderFeatures(ids: string[]) {
    await this.prisma.$transaction(
      ids.map((id, index) =>
        this.prisma.heroFeature.update({
          where: { id },
          data: { sortOrder: index },
        }),
      ),
    );
    return this.prisma.heroFeature.findMany({ orderBy: { sortOrder: 'asc' } });
  }
}
