import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { extname } from 'path';
import { ContactWorkingHoursMode } from '@prisma/client';
import { uploadsBaseUrl } from '../common/utils/uploads-url';
import { PrismaService } from '../database/prisma.service';
import type { ManagerWorkDay } from './contacts-schedule';
import {
  DEFAULT_GENERAL_WORKING_HOURS,
  mapWorkingHours,
  normalizeContactSalonImages,
  requestedTemporaryWorkingHours,
  salonInclude,
  type GeneralWorkingHours,
} from './contacts-schedule.mapper';
import { ContactsScheduleService } from './contacts-schedule.service';
import type {
  ContactEmployeeOption,
  ContactHolidayItem,
  ContactOfficeOption,
  ContactSalonData,
  ContactsPageData,
  ManagersAtWorkData,
  PublicContactsData,
  WorkingHoursData,
} from './contacts.types';
import {
  ContactSalonManagerDto,
  CreateContactSalonDto,
  UpdateContactsPageDto,
} from './dto/contacts.dto';
import { UpdateContactSalonDto } from './dto/update-contact-salon.dto';

/** Фото салона из запроса: список images, а если он не передан — устаревшее одиночное imageUrl. */
function requestedImages(dto: { images?: string[]; imageUrl?: string | null }): string[] {
  if (dto.images !== undefined) return normalizeContactSalonImages(dto.images);
  return normalizeContactSalonImages([dto.imageUrl]);
}

function workingHoursColumns(hours: WorkingHoursData) {
  return {
    workingHoursWeekdays: hours.weekdays,
    workingHoursSaturday: hours.saturday,
    workingHoursSunday: hours.sunday,
  };
}

/**
 * Контакты: страница «Контакты», салоны с менеджерами и загрузка фото.
 * Режим работы салонов считается по данным «Рабочих дней» в ContactsScheduleService.
 */
@Injectable()
export class ContactsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schedule: ContactsScheduleService,
  ) {}

  async getPublic(): Promise<PublicContactsData> {
    const [pageBlock, salons, footerBlock] = await Promise.all([
      this.prisma.contactsPageBlock.findUnique({ where: { id: 'main' } }),
      this.prisma.contactSalon.findMany({
        where: { isPublished: true },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
        include: salonInclude,
      }),
      // Общий режим работы — из подвала сайта: им дополняются пустые строки режима салона
      this.prisma.footerBlock.findFirst({ where: { id: 'main' } }),
    ]);

    const page =
      pageBlock && pageBlock.isPublished
        ? {
            pageTitle: pageBlock.pageTitle.trim() || 'Контакты',
            introText: pageBlock.introText?.trim() || null,
            isPublished: true,
          }
        : null;

    const general: GeneralWorkingHours = footerBlock
      ? {
          weekdays: footerBlock.workingHoursWeekdays,
          saturday: footerBlock.workingHoursSaturday,
          sunday: footerBlock.workingHoursSunday,
        }
      : DEFAULT_GENERAL_WORKING_HOURS;

    return {
      page,
      salons: await this.schedule.toApiSalons(salons, { general }),
    };
  }

  /**
   * Рабочие дни менеджеров на сейчас — для кружков у имён на сайте (кто сейчас на работе).
   * Отдельный ответ для частого опроса, пока открыта страница: только менеджеры
   * опубликованных салонов с учётом времени.
   */
  async getManagersAtWork(): Promise<ManagersAtWorkData> {
    const salons = await this.prisma.contactSalon.findMany({
      where: { isPublished: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      include: salonInclude,
    });
    const managers: Record<string, ManagerWorkDay> = {};
    for (const salon of await this.schedule.toApiSalons(salons, {})) {
      for (const manager of salon.managers) {
        if (manager.workDay) managers[manager.id] = manager.workDay;
      }
    }
    return { managers };
  }

  async getAdminPage(): Promise<ContactsPageData> {
    const block = await this.prisma.contactsPageBlock.findUnique({ where: { id: 'main' } });
    if (!block) {
      return {
        pageTitle: 'Контакты',
        introText: null,
        isPublished: true,
      };
    }
    return {
      pageTitle: block.pageTitle.trim() || 'Контакты',
      introText: block.introText?.trim() || null,
      isPublished: block.isPublished,
    };
  }

  async updateAdminPage(dto: UpdateContactsPageDto): Promise<ContactsPageData> {
    const block = await this.prisma.contactsPageBlock.upsert({
      where: { id: 'main' },
      update: {
        ...(dto.pageTitle !== undefined && { pageTitle: dto.pageTitle.trim() }),
        ...(dto.introText !== undefined && { introText: dto.introText?.trim() || null }),
        ...(dto.isPublished !== undefined && { isPublished: dto.isPublished }),
      },
      create: {
        id: 'main',
        pageTitle: dto.pageTitle?.trim() || 'Контакты',
        introText: dto.introText?.trim() || null,
        isPublished: dto.isPublished ?? true,
      },
    });
    return {
      pageTitle: block.pageTitle,
      introText: block.introText,
      isPublished: block.isPublished,
    };
  }

  async listAdminSalons(): Promise<ContactSalonData[]> {
    const items = await this.prisma.contactSalon.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      include: salonInclude,
    });
    return this.schedule.toApiSalons(items, {});
  }

  async getAdminSalon(id: string): Promise<ContactSalonData> {
    const item = await this.prisma.contactSalon.findUnique({
      where: { id },
      include: salonInclude,
    });
    if (!item) throw new NotFoundException('Салон не найден');
    return (await this.schedule.toApiSalons([item], {}))[0]!;
  }

  /** Активные офисы с недельным графиком — выбрать, по какому офису работает салон. */
  listOfficeOptions(): Promise<ContactOfficeOption[]> {
    return this.schedule.listOfficeOptions();
  }

  /** Сотрудники, которых можно привязать к менеджеру. */
  listEmployeeOptions(): Promise<ContactEmployeeOption[]> {
    return this.schedule.listEmployeeOptions();
  }

  /** Праздничные дни вперёд (сегодня и позже) — в админку контактов. */
  listHolidays(): Promise<ContactHolidayItem[]> {
    return this.schedule.listHolidays();
  }

  /** Привязки из запроса должны существовать; менеджер — иметь имя для показа на сайте. */
  private async validateBindings(
    dto: Pick<CreateContactSalonDto, 'officeId' | 'managers'>,
  ): Promise<void> {
    if (dto.officeId) {
      const office = await this.prisma.office.findUnique({
        where: { id: dto.officeId },
        select: { id: true },
      });
      if (!office) throw new BadRequestException('Офис не найден');
    }
    const employeeIds = [...new Set((dto.managers ?? []).map((m) => m.userId?.trim()))].filter(
      (id): id is string => Boolean(id),
    );
    if (employeeIds.length === 0) return;
    const employees = await this.prisma.user.findMany({
      where: { id: { in: employeeIds } },
      select: { id: true, firstName: true },
    });
    const firstNameById = new Map(employees.map((e) => [e.id, e.firstName?.trim() || '']));
    for (const manager of dto.managers ?? []) {
      const employeeId = manager.userId?.trim();
      if (!employeeId) continue;
      if (!firstNameById.has(employeeId)) {
        throw new BadRequestException('Сотрудник не найден');
      }
      if (!firstNameById.get(employeeId) && !manager.name?.trim()) {
        throw new BadRequestException(
          'У сотрудника не заполнено имя — укажите имя менеджера вручную',
        );
      }
    }
  }

  async createSalon(dto: CreateContactSalonDto): Promise<ContactSalonData> {
    await this.validateBindings(dto);
    const item = await this.prisma.contactSalon.create({
      data: {
        name: dto.name.trim(),
        address: dto.address.trim(),
        phone: dto.phone?.trim() || null,
        images: requestedImages(dto),
        workingHoursMode: dto.workingHoursMode ?? ContactWorkingHoursMode.OFFICE,
        ...(dto.officeId !== undefined && { officeId: dto.officeId || null }),
        workOnHolidays: dto.workOnHolidays ?? false,
        ...workingHoursColumns(mapWorkingHours(dto.workingHours)),
        temporaryWorkingHours: requestedTemporaryWorkingHours(dto.temporaryWorkingHours),
        sortOrder: dto.sortOrder ?? 0,
        isPublished: dto.isPublished ?? true,
        managers: {
          create: this.buildManagersCreate(dto.managers),
        },
      },
      include: salonInclude,
    });
    return (await this.schedule.toApiSalons([item], {}))[0]!;
  }

  async updateSalon(id: string, dto: UpdateContactSalonDto): Promise<ContactSalonData> {
    await this.getAdminSalon(id);
    await this.validateBindings(dto);
    const item = await this.prisma.$transaction(async (tx) => {
      if (dto.managers !== undefined) {
        await tx.contactSalonManager.deleteMany({ where: { salonId: id } });
      }
      return tx.contactSalon.update({
        where: { id },
        data: {
          ...(dto.name !== undefined && { name: dto.name.trim() }),
          ...(dto.address !== undefined && { address: dto.address.trim() }),
          ...(dto.phone !== undefined && { phone: dto.phone?.trim() || null }),
          ...((dto.images !== undefined || dto.imageUrl !== undefined) && {
            images: requestedImages(dto),
          }),
          ...(dto.workingHoursMode !== undefined && { workingHoursMode: dto.workingHoursMode }),
          ...(dto.officeId !== undefined && { officeId: dto.officeId || null }),
          ...(dto.workOnHolidays !== undefined && { workOnHolidays: dto.workOnHolidays }),
          ...(dto.workingHours !== undefined &&
            workingHoursColumns(mapWorkingHours(dto.workingHours))),
          ...(dto.temporaryWorkingHours !== undefined && {
            temporaryWorkingHours: requestedTemporaryWorkingHours(dto.temporaryWorkingHours),
          }),
          ...(dto.sortOrder !== undefined && { sortOrder: dto.sortOrder }),
          ...(dto.isPublished !== undefined && { isPublished: dto.isPublished }),
          ...(dto.managers !== undefined && {
            managers: { create: this.buildManagersCreate(dto.managers) },
          }),
        },
        include: salonInclude,
      });
    });
    return (await this.schedule.toApiSalons([item], {}))[0]!;
  }

  async removeSalon(id: string): Promise<void> {
    await this.getAdminSalon(id);
    await this.prisma.contactSalon.delete({ where: { id } });
  }

  /** Фото салона или менеджера: общий каталог uploads/contacts; имя файла — уникальное,
   * чтобы одновременная загрузка нескольких фото не перезаписала соседние. */
  async uploadImage(file: Express.Multer.File, baseUrl: string): Promise<{ imageUrl: string }> {
    if (!file?.path) {
      throw new ConflictException('Файл не загружен');
    }
    const uploadsDir = path.join(process.cwd(), 'uploads', 'contacts');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
    const ext = extname(file.originalname) || '.jpg';
    const suffix = Math.random().toString(36).slice(2, 8);
    const filename = `salon-${Date.now()}-${suffix}${ext}`;
    const destPath = path.join(uploadsDir, filename);
    fs.renameSync(file.path, destPath);
    const imageUrl = `/uploads/contacts/${filename}`;
    const prefix = uploadsBaseUrl(baseUrl);
    return { imageUrl: `${prefix}${imageUrl}` };
  }

  /** Менеджеры без имени и без привязки к сотруднику не сохраняются. */
  private buildManagersCreate(managers?: ContactSalonManagerDto[]) {
    if (!managers?.length) return [];
    return managers
      .filter((m) => m.name?.trim() || m.userId?.trim())
      .map((m, index) => ({
        name: m.name?.trim() || '',
        userId: m.userId?.trim() || null,
        phone: m.phone?.trim() || null,
        email: m.email?.trim() || null,
        responsibilities: m.responsibilities?.trim() || null,
        photoUrl: m.photoUrl?.trim() || null,
        sortOrder: m.sortOrder ?? index,
      }));
  }
}
