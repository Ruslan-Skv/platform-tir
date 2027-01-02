import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { CompanyProfileService } from '../company-profile/company-profile.service';
import { UpdateSiteSeoDto } from './dto/update-site-seo.dto';

export interface SiteSeoData {
  metaTitle: string;
  metaDescription: string;
}

export interface AdminSiteSeoData extends SiteSeoData {
  /** Значения по умолчанию — кнопка «Вернуть значения по умолчанию» в админке. */
  defaults: SiteSeoData;
}

export const DEFAULT_SITE_SEO_DESCRIPTION = 'Платформа для дизайна интерьеров и покупки товаров';

/** Заголовок, пока название компании не заполнено в профиле. */
export const FALLBACK_SITE_TITLE = 'Сайт';

/** Заголовок и описание — строки в одну линию: пробелы и переносы схлопываются, края обрезаются. */
function normalizeLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

@Injectable()
export class SiteSeoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly companyProfile: CompanyProfileService,
  ) {}

  async getPublic(): Promise<SiteSeoData> {
    const defaults = await this.defaults();
    return this.mapBlock(await this.findBlock(), defaults);
  }

  async getAdmin(): Promise<AdminSiteSeoData> {
    const defaults = await this.defaults();
    return { ...this.mapBlock(await this.findBlock(), defaults), defaults };
  }

  async update(dto: UpdateSiteSeoDto): Promise<AdminSiteSeoData> {
    const metaTitle = dto.metaTitle === undefined ? undefined : normalizeLine(dto.metaTitle);
    const metaDescription =
      dto.metaDescription === undefined ? undefined : normalizeLine(dto.metaDescription);
    const defaults = await this.defaults();

    const block = await this.prisma.siteSeoBlock.upsert({
      where: { id: 'main' },
      update: {
        ...(metaTitle !== undefined && { metaTitle }),
        ...(metaDescription !== undefined && { metaDescription }),
      },
      create: {
        id: 'main',
        metaTitle: metaTitle || defaults.metaTitle,
        metaDescription: metaDescription || defaults.metaDescription,
      },
    });
    return { ...this.mapBlock(block, defaults), defaults };
  }

  private findBlock() {
    return this.prisma.siteSeoBlock.findUnique({ where: { id: 'main' } });
  }

  /** Значения по умолчанию: заголовок — название компании из профиля. */
  private async defaults(): Promise<SiteSeoData> {
    const { name } = await this.companyProfile.getEffective();
    return {
      metaTitle: name || FALLBACK_SITE_TITLE,
      metaDescription: DEFAULT_SITE_SEO_DESCRIPTION,
    };
  }

  /** Строки нет или поле пустое — отдаём значение по умолчанию: сайт всегда с заголовком. */
  private mapBlock(
    block: { metaTitle: string; metaDescription: string } | null,
    defaults: SiteSeoData,
  ): SiteSeoData {
    return {
      metaTitle: (block && normalizeLine(block.metaTitle)) || defaults.metaTitle,
      metaDescription: (block && normalizeLine(block.metaDescription)) || defaults.metaDescription,
    };
  }
}
