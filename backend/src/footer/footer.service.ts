import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { uploadsBaseUrl } from '../common/utils/uploads-url';
import * as path from 'path';
import { CompanyProfileService } from '../company-profile/company-profile.service';

export interface FooterLink {
  id: string;
  name: string;
  href: string;
  sortOrder: number;
}

export interface FooterSectionData {
  id: string;
  title: string;
  links: FooterLink[];
  sortOrder: number;
}

export interface FooterData {
  block: {
    workingHours: { weekdays: string; saturday: string; sunday: string };
    phone: string;
    email: string;
    developer: string;
    copyrightCompanyName: string;
    socialLinks: {
      vk: { name: string; href: string; icon: string; ariaLabel: string };
    };
  };
  sections: FooterSectionData[];
}

@Injectable()
export class FooterService {
  constructor(
    private prisma: PrismaService,
    private readonly companyProfile: CompanyProfileService,
  ) {}

  private mergeFooterSections(
    sections: Array<{
      id: string;
      title: string;
      sortOrder: number;
      links: Array<{ id: string; name: string; href: string; sortOrder: number }>;
    }>,
  ): FooterSectionData[] {
    const merged = new Map<
      string,
      {
        id: string;
        title: string;
        sortOrder: number;
        linksByHref: Map<string, FooterLink>;
      }
    >();

    for (const section of sections) {
      const existing = merged.get(section.title);
      if (!existing) {
        merged.set(section.title, {
          id: section.id,
          title: section.title,
          sortOrder: section.sortOrder,
          linksByHref: new Map(),
        });
      }

      const entry = merged.get(section.title)!;
      if (section.sortOrder < entry.sortOrder) {
        entry.sortOrder = section.sortOrder;
      }

      for (const link of section.links) {
        entry.linksByHref.set(link.href, {
          id: link.id,
          name: link.name,
          href: link.href,
          sortOrder: link.sortOrder,
        });
      }
    }

    return Array.from(merged.values())
      .map((section) => ({
        id: section.id,
        title: section.title,
        sortOrder: section.sortOrder,
        links: Array.from(section.linksByHref.values()).sort(
          (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'ru'),
        ),
      }))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }

  async getData(baseUrl?: string): Promise<FooterData> {
    const [block, sections] = await Promise.all([
      this.prisma.footerBlock.findFirst({ where: { id: 'main' } }),
      this.prisma.footerSection.findMany({
        include: {
          links: { orderBy: { sortOrder: 'asc' } },
        },
        orderBy: { sortOrder: 'asc' },
      }),
    ]);

    const prefix = uploadsBaseUrl(baseUrl);
    // Если блок подвала ещё не заполнен — название, телефон и email берутся из профиля компании
    const brand = await this.companyProfile.getEffective();

    const vkIconRaw = block?.vkIcon ?? '/images/icons-vk.png';
    const vkIcon = vkIconRaw.startsWith('http')
      ? vkIconRaw
      : vkIconRaw.startsWith('/uploads/')
        ? prefix
          ? `${prefix}${vkIconRaw}`
          : vkIconRaw
        : vkIconRaw;

    return {
      block: block
        ? {
            workingHours: {
              weekdays: block.workingHoursWeekdays,
              saturday: block.workingHoursSaturday,
              sunday: block.workingHoursSunday,
            },
            phone: block.phone,
            email: block.email,
            developer: block.developer,
            copyrightCompanyName: block.copyrightCompanyName,
            socialLinks: {
              vk: {
                name: 'ВКонтакте',
                href: block.vkHref,
                icon: vkIcon,
                ariaLabel: 'ВКонтакте',
              },
            },
          }
        : {
            // Часы работы не вшиваем: пока блок не заполнен, строка с ними не показывается
            workingHours: { weekdays: '', saturday: '', sunday: '' },
            phone: brand.phone,
            email: brand.email,
            developer: '',
            copyrightCompanyName: brand.name,
            socialLinks: {
              vk: {
                name: 'ВКонтакте',
                href: '',
                icon: '/images/icons-vk.png',
                ariaLabel: 'ВКонтакте',
              },
            },
          },
      sections: this.mergeFooterSections(sections),
    };
  }

  async updateBlock(data: {
    workingHoursWeekdays?: string;
    workingHoursSaturday?: string;
    workingHoursSunday?: string;
    phone?: string;
    email?: string;
    developer?: string;
    copyrightCompanyName?: string;
    vkHref?: string;
    vkIcon?: string;
  }) {
    const brand = await this.companyProfile.getEffective();
    return this.prisma.footerBlock.upsert({
      where: { id: 'main' },
      create: {
        id: 'main',
        workingHoursWeekdays: data.workingHoursWeekdays ?? '',
        workingHoursSaturday: data.workingHoursSaturday ?? '',
        workingHoursSunday: data.workingHoursSunday ?? '',
        phone: data.phone ?? brand.phone,
        email: data.email ?? brand.email,
        developer: data.developer ?? '',
        copyrightCompanyName: data.copyrightCompanyName ?? brand.name,
        vkHref: data.vkHref ?? '',
        vkIcon: data.vkIcon ?? '/images/icons-vk.png',
      },
      update: {
        ...(data.workingHoursWeekdays !== undefined && {
          workingHoursWeekdays: data.workingHoursWeekdays,
        }),
        ...(data.workingHoursSaturday !== undefined && {
          workingHoursSaturday: data.workingHoursSaturday,
        }),
        ...(data.workingHoursSunday !== undefined && {
          workingHoursSunday: data.workingHoursSunday,
        }),
        ...(data.phone !== undefined && { phone: data.phone }),
        ...(data.email !== undefined && { email: data.email }),
        ...(data.developer !== undefined && { developer: data.developer }),
        ...(data.copyrightCompanyName !== undefined && {
          copyrightCompanyName: data.copyrightCompanyName,
        }),
        ...(data.vkHref !== undefined && { vkHref: data.vkHref }),
        ...(data.vkIcon !== undefined && { vkIcon: data.vkIcon }),
      },
    });
  }

  async uploadVkIcon(file: Express.Multer.File, baseUrl: string): Promise<{ vkIcon: string }> {
    if (!file?.path) {
      throw new BadRequestException('Файл не загружен');
    }
    const filename = path.basename(file.path);
    const iconUrl = `/uploads/footer/${filename}`;
    const prefix = uploadsBaseUrl(baseUrl);
    const fullUrl = `${prefix}${iconUrl}`;
    const brand = await this.companyProfile.getEffective();

    await this.prisma.footerBlock.upsert({
      where: { id: 'main' },
      create: {
        id: 'main',
        workingHoursWeekdays: 'пн-пт: 11-19',
        workingHoursSaturday: 'сб: 12-16',
        workingHoursSunday: 'вс: выходной',
        phone: brand.phone,
        email: brand.email,
        developer: '',
        copyrightCompanyName: brand.name,
        vkHref: '',
        vkIcon: iconUrl,
      },
      update: { vkIcon: iconUrl },
    });

    return { vkIcon: fullUrl };
  }

  async createSection(title: string) {
    const count = await this.prisma.footerSection.count();
    const section = await this.prisma.footerSection.create({
      data: { title, sortOrder: count },
    });
    return {
      id: section.id,
      title: section.title,
      sortOrder: section.sortOrder,
      links: [] as FooterLink[],
    };
  }

  async updateSection(id: string, data: { title?: string }) {
    const section = await this.prisma.footerSection.findUnique({ where: { id } });
    if (!section) throw new NotFoundException('Секция не найдена');
    return this.prisma.footerSection.update({
      where: { id },
      data: { ...(data.title !== undefined && { title: data.title }) },
    });
  }

  async deleteSection(id: string) {
    const section = await this.prisma.footerSection.findUnique({ where: { id } });
    if (!section) throw new NotFoundException('Секция не найдена');
    await this.prisma.footerSection.delete({ where: { id } });
    return { success: true };
  }

  async reorderSections(ids: string[]) {
    await this.prisma.$transaction(
      ids.map((id, index) =>
        this.prisma.footerSection.update({
          where: { id },
          data: { sortOrder: index },
        }),
      ),
    );
    return this.prisma.footerSection.findMany({
      include: { links: { orderBy: { sortOrder: 'asc' } } },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async createLink(sectionId: string, data: { name: string; href: string }) {
    const count = await this.prisma.footerSectionLink.count({
      where: { sectionId },
    });
    return this.prisma.footerSectionLink.create({
      data: { ...data, sectionId, sortOrder: count },
    });
  }

  async updateLink(id: string, data: { name?: string; href?: string }) {
    const link = await this.prisma.footerSectionLink.findUnique({ where: { id } });
    if (!link) throw new NotFoundException('Ссылка не найдена');

    const updated = await this.prisma.footerSectionLink.update({
      where: { id },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.href !== undefined && { href: data.href }),
      },
    });

    if (data.name !== undefined && link.href === '/mission') {
      await this.prisma.footerSectionLink.updateMany({
        where: { href: '/mission', NOT: { id } },
        data: { name: data.name },
      });
    }

    return updated;
  }

  async deleteLink(id: string) {
    const link = await this.prisma.footerSectionLink.findUnique({ where: { id } });
    if (!link) throw new NotFoundException('Ссылка не найдена');
    await this.prisma.footerSectionLink.delete({ where: { id } });
    return { success: true };
  }

  async reorderLinks(sectionId: string, ids: string[]) {
    await this.prisma.$transaction(
      ids.map((id, index) =>
        this.prisma.footerSectionLink.update({
          where: { id },
          data: { sortOrder: index },
        }),
      ),
    );
    return this.prisma.footerSectionLink.findMany({
      where: { sectionId },
      orderBy: { sortOrder: 'asc' },
    });
  }
}
