import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { UpdateSiteSeoDto } from './dto/update-site-seo.dto';

export interface SiteSeoData {
  metaTitle: string;
  metaDescription: string;
}

export interface AdminSiteSeoData extends SiteSeoData {
  /** Значения по умолчанию — кнопка «Вернуть значения по умолчанию» в админке. */
  defaults: SiteSeoData;
}

export const DEFAULT_SITE_SEO: SiteSeoData = {
  metaTitle: 'Территория интерьерных решений',
  metaDescription: 'Платформа для дизайна интерьеров и покупки товаров',
};

/** Заголовок и описание — строки в одну линию: пробелы и переносы схлопываются, края обрезаются. */
function normalizeLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

@Injectable()
export class SiteSeoService {
  constructor(private readonly prisma: PrismaService) {}

  async getPublic(): Promise<SiteSeoData> {
    return this.mapBlock(await this.findBlock());
  }

  async getAdmin(): Promise<AdminSiteSeoData> {
    return { ...this.mapBlock(await this.findBlock()), defaults: DEFAULT_SITE_SEO };
  }

  async update(dto: UpdateSiteSeoDto): Promise<AdminSiteSeoData> {
    const metaTitle = dto.metaTitle === undefined ? undefined : normalizeLine(dto.metaTitle);
    const metaDescription =
      dto.metaDescription === undefined ? undefined : normalizeLine(dto.metaDescription);

    const block = await this.prisma.siteSeoBlock.upsert({
      where: { id: 'main' },
      update: {
        ...(metaTitle !== undefined && { metaTitle }),
        ...(metaDescription !== undefined && { metaDescription }),
      },
      create: {
        id: 'main',
        metaTitle: metaTitle || DEFAULT_SITE_SEO.metaTitle,
        metaDescription: metaDescription || DEFAULT_SITE_SEO.metaDescription,
      },
    });
    return { ...this.mapBlock(block), defaults: DEFAULT_SITE_SEO };
  }

  private findBlock() {
    return this.prisma.siteSeoBlock.findUnique({ where: { id: 'main' } });
  }

  /** Строки нет или поле пустое — отдаём значение по умолчанию: сайт всегда с заголовком. */
  private mapBlock(block: { metaTitle: string; metaDescription: string } | null): SiteSeoData {
    return {
      metaTitle: (block && normalizeLine(block.metaTitle)) || DEFAULT_SITE_SEO.metaTitle,
      metaDescription:
        (block && normalizeLine(block.metaDescription)) || DEFAULT_SITE_SEO.metaDescription,
    };
  }
}
