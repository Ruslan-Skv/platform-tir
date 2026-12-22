import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { extname } from 'path';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { uploadsBaseUrl } from '../common/utils/uploads-url';
import {
  ContactSalonManagerDto,
  CreateContactSalonDto,
  TemporaryWorkingHoursDto,
  UpdateContactsPageDto,
  WorkingHoursDto,
} from './dto/contacts.dto';
import { UpdateContactSalonDto } from './dto/update-contact-salon.dto';

export interface ContactsPageData {
  pageTitle: string;
  introText: string | null;
  isPublished: boolean;
}

export interface ContactSalonManagerData {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  /** Чем занимается менеджер: задачи и вопросы, с которыми к нему обращаться */
  responsibilities: string | null;
  photoUrl: string | null;
  sortOrder: number;
}

/** Режим работы тремя строками — как в подвале сайта */
export interface WorkingHoursData {
  weekdays: string | null;
  saturday: string | null;
  sunday: string | null;
}

export interface TemporaryWorkingHoursData extends WorkingHoursData {
  /** Повод: «Отпуск», «Праздничные дни» */
  title: string | null;
  /** Первый день периода (ГГГГ-ММ-ДД, включительно); null — без ограничения */
  dateFrom: string | null;
  /** Последний день периода (ГГГГ-ММ-ДД, включительно); null — бессрочно */
  dateTo: string | null;
  /** Действует сегодня */
  active: boolean;
}

export interface ContactSalonData {
  id: string;
  name: string;
  address: string;
  phone: string | null;
  /** Фото салона в порядке показа; первое — основное */
  images: string[];
  /**
   * Стандартный режим работы. В админке — как заполнено (null — на сайте берётся общий режим
   * из подвала); в публичной выдаче — строки для показа: пустые заменены общим режимом.
   */
  workingHours: WorkingHoursData;
  /**
   * Временные режимы на периоды (отпуск, праздники). В админке — все, с признаком active,
   * как заполнено; в публичной выдаче — только действующие сегодня, причём пустые строки
   * в них заменены строками стандартного режима салона.
   */
  temporaryWorkingHours: TemporaryWorkingHoursData[];
  sortOrder: number;
  isPublished: boolean;
  managers: ContactSalonManagerData[];
}

export interface PublicContactsData {
  page: ContactsPageData | null;
  salons: ContactSalonData[];
}

type SalonWithManagers = {
  id: string;
  name: string;
  address: string;
  phone: string | null;
  images: Prisma.JsonValue;
  workingHoursWeekdays: string | null;
  workingHoursSaturday: string | null;
  workingHoursSunday: string | null;
  temporaryWorkingHours: Prisma.JsonValue;
  sortOrder: number;
  isPublished: boolean;
  managers: Array<{
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    responsibilities: string | null;
    photoUrl: string | null;
    sortOrder: number;
  }>;
};

type StoredTemporaryWorkingHours = Omit<TemporaryWorkingHoursData, 'active'>;

/** Общий режим работы — три строки, как в подвале сайта */
type GeneralWorkingHours = { weekdays: string; saturday: string; sunday: string };

/** Часовой пояс компании: по нему считается «сегодня» для периодов временного режима */
const COMPANY_TIME_ZONE = 'Europe/Moscow';

/** Общий режим, если блок подвала ещё не создан — те же значения по умолчанию, что у FooterBlock */
const DEFAULT_GENERAL_WORKING_HOURS: GeneralWorkingHours = {
  weekdays: 'пн-пт: 11-19',
  saturday: 'сб: 12-16',
  sunday: 'вс: выходной',
};

/** Фото салона из JSON-списка: только непустые строки без повторов, в том же порядке. */
export function normalizeContactSalonImages(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const urls: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const url = item.trim();
    if (url && !urls.includes(url)) urls.push(url);
  }
  return urls;
}

/** Фото салона из запроса: список images, а если он не передан — устаревшее одиночное imageUrl. */
function requestedImages(dto: { images?: string[]; imageUrl?: string | null }): string[] {
  if (dto.images !== undefined) return normalizeContactSalonImages(dto.images);
  return normalizeContactSalonImages([dto.imageUrl]);
}

/** Сегодня в часовом поясе компании, ГГГГ-ММ-ДД (даты периода сравниваются как строки). */
export function todayCompanyDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: COMPANY_TIME_ZONE }).format(now);
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function isoDate(value: unknown): string | null {
  const date = text(value);
  return date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
}

function mapWorkingHours(dto: Partial<WorkingHoursDto> | null | undefined): WorkingHoursData {
  return {
    weekdays: text(dto?.weekdays),
    saturday: text(dto?.saturday),
    sunday: text(dto?.sunday),
  };
}

/**
 * Временные режимы из JSON-списка (база или запрос): у каждой записи — повод, период
 * и строки режима. Совсем пустые записи отбрасываются.
 */
export function normalizeTemporaryWorkingHours(value: unknown): StoredTemporaryWorkingHours[] {
  if (!Array.isArray(value)) return [];
  const result: StoredTemporaryWorkingHours[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const hours = mapWorkingHours(record);
    const title = text(record.title);
    const dateFrom = isoDate(record.dateFrom);
    const dateTo = isoDate(record.dateTo);
    const hasAnything =
      title || dateFrom || dateTo || hours.weekdays || hours.saturday || hours.sunday;
    if (!hasAnything) continue;
    result.push({ title, dateFrom, dateTo, ...hours });
  }
  return result;
}

/** Действует ли период в дату `today` (ГГГГ-ММ-ДД): границы включительные, пустая — без ограничения. */
export function isTemporaryWorkingHoursActive(
  hours: Pick<StoredTemporaryWorkingHours, 'dateFrom' | 'dateTo'>,
  today: string,
): boolean {
  return (!hours.dateFrom || hours.dateFrom <= today) && (!hours.dateTo || today <= hours.dateTo);
}

/** Временные режимы из запроса: очистка списка и проверка периодов. */
function requestedTemporaryWorkingHours(
  value: TemporaryWorkingHoursDto[] | undefined,
): StoredTemporaryWorkingHours[] {
  const list = normalizeTemporaryWorkingHours(value);
  for (const hours of list) {
    if (hours.dateFrom && hours.dateTo && hours.dateFrom > hours.dateTo) {
      throw new BadRequestException(
        'Во временном режиме работы дата начала периода должна быть не позже даты окончания',
      );
    }
  }
  return list;
}

function workingHoursColumns(hours: WorkingHoursData) {
  return {
    workingHoursWeekdays: hours.weekdays,
    workingHoursSaturday: hours.saturday,
    workingHoursSunday: hours.sunday,
  };
}

function mapManager(m: SalonWithManagers['managers'][number]): ContactSalonManagerData {
  return {
    id: m.id,
    name: m.name.trim(),
    phone: m.phone?.trim() || null,
    email: m.email?.trim() || null,
    responsibilities: m.responsibilities?.trim() || null,
    photoUrl: m.photoUrl?.trim() || null,
    sortOrder: m.sortOrder,
  };
}

/**
 * Салон для ответа API. `general` передаётся только для публичной выдачи: тогда пустые
 * строки режима заменяются общим режимом из подвала (строки временных режимов — строками
 * стандартного режима салона), а из временных остаются только действующие сегодня.
 * Без него (админка) — как заполнено, со всеми временными режимами.
 */
function mapSalon(
  salon: SalonWithManagers,
  today: string,
  general?: GeneralWorkingHours,
): ContactSalonData {
  const stored = mapWorkingHours({
    weekdays: salon.workingHoursWeekdays,
    saturday: salon.workingHoursSaturday,
    sunday: salon.workingHoursSunday,
  });
  const workingHours: WorkingHoursData = general
    ? {
        weekdays: stored.weekdays ?? general.weekdays,
        saturday: stored.saturday ?? general.saturday,
        sunday: stored.sunday ?? general.sunday,
      }
    : stored;
  const temporary = normalizeTemporaryWorkingHours(salon.temporaryWorkingHours).map((hours) => ({
    ...hours,
    // Временный режим уточняет стандартный построчно: пустая строка — как обычно
    weekdays: general ? (hours.weekdays ?? workingHours.weekdays) : hours.weekdays,
    saturday: general ? (hours.saturday ?? workingHours.saturday) : hours.saturday,
    sunday: general ? (hours.sunday ?? workingHours.sunday) : hours.sunday,
    active: isTemporaryWorkingHoursActive(hours, today),
  }));

  return {
    id: salon.id,
    name: salon.name.trim(),
    address: salon.address.trim(),
    phone: salon.phone?.trim() || null,
    images: normalizeContactSalonImages(salon.images),
    workingHours: general
      ? {
          weekdays: workingHours.weekdays ?? general.weekdays,
          saturday: workingHours.saturday ?? general.saturday,
          sunday: workingHours.sunday ?? general.sunday,
        }
      : workingHours,
    temporaryWorkingHours: general ? temporary.filter((hours) => hours.active) : temporary,
    sortOrder: salon.sortOrder,
    isPublished: salon.isPublished,
    managers: salon.managers
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
      .map(mapManager),
  };
}

const salonInclude = {
  managers: { orderBy: [{ sortOrder: 'asc' as const }, { name: 'asc' as const }] },
};

@Injectable()
export class ContactsService {
  constructor(private readonly prisma: PrismaService) {}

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
      salons: salons.map((salon) => mapSalon(salon, todayCompanyDate(), general)),
    };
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
    return items.map((item) => mapSalon(item, todayCompanyDate()));
  }

  async getAdminSalon(id: string): Promise<ContactSalonData> {
    const item = await this.prisma.contactSalon.findUnique({
      where: { id },
      include: salonInclude,
    });
    if (!item) throw new NotFoundException('Салон не найден');
    return mapSalon(item, todayCompanyDate());
  }

  async createSalon(dto: CreateContactSalonDto): Promise<ContactSalonData> {
    const item = await this.prisma.contactSalon.create({
      data: {
        name: dto.name.trim(),
        address: dto.address.trim(),
        phone: dto.phone?.trim() || null,
        images: requestedImages(dto),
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
    return mapSalon(item, todayCompanyDate());
  }

  async updateSalon(id: string, dto: UpdateContactSalonDto): Promise<ContactSalonData> {
    await this.getAdminSalon(id);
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
    return mapSalon(item, todayCompanyDate());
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

  private buildManagersCreate(managers?: ContactSalonManagerDto[]) {
    if (!managers?.length) return [];
    return managers
      .filter((m) => m.name.trim())
      .map((m, index) => ({
        name: m.name.trim(),
        phone: m.phone?.trim() || null,
        email: m.email?.trim() || null,
        responsibilities: m.responsibilities?.trim() || null,
        photoUrl: m.photoUrl?.trim() || null,
        sortOrder: m.sortOrder ?? index,
      }));
  }
}
