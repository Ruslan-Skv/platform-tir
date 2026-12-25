import { Injectable } from '@nestjs/common';
import { UserRole, WorkDayRequestStatus, WorkDayStatus } from '@prisma/client';
import { ADMIN_ROLES } from '../common/config/admin-roles.config';
import { addDaysUtc } from '../common/utils/effective-periods.helper';
import { PrismaService } from '../database/prisma.service';
import { DEFAULT_WORK_DAY_SETTINGS } from '../work-schedule/work-day.constants';
import { OFFICE_WORK_SCHEDULE_SELECT } from '../work-schedule/work-day-schedule.helpers';
import { getTodayDateInTimezone } from '../work-schedule/work-day.utils';
import {
  SCHEDULE_LOOKAHEAD_DAYS,
  isoDate,
  officeWeeklySchedule,
  weeklyScheduleLines,
  type ScheduleData,
} from './contacts-schedule';
import {
  autoCloseTime,
  mapSalon,
  NO_SCHEDULE_DATA,
  type GeneralWorkingHours,
  type OfficeRecord,
  type SalonRecord,
  type ScheduleContext,
} from './contacts-schedule.mapper';
import type {
  ContactEmployeeOption,
  ContactHolidayItem,
  ContactOfficeOption,
  ContactSalonData,
} from './contacts.types';

/**
 * Данные «Рабочих дней» для режима салонов: графики офисов, праздники, отпуска
 * и согласованные заявки сотрудников, а также справочники для привязок в админке
 * контактов. Чистый расчёт режима — в contacts-schedule.ts, преобразование записей
 * базы в ответ API — в contacts-schedule.mapper.ts.
 */
@Injectable()
export class ContactsScheduleService {
  constructor(private readonly prisma: PrismaService) {}

  /** Активные офисы с недельным графиком — выбрать, по какому офису работает салон. */
  async listOfficeOptions(): Promise<ContactOfficeOption[]> {
    const today = getTodayDateInTimezone();
    const [offices, data] = await Promise.all([
      this.prisma.office.findMany({
        where: { isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: { ...OFFICE_WORK_SCHEDULE_SELECT, address: true },
      }),
      this.loadScheduleData([], today),
    ]);
    return offices.map((office) => ({
      id: office.id,
      name: office.name,
      address: office.address,
      weeklyLines: weeklyScheduleLines(officeWeeklySchedule(office, today, data)),
    }));
  }

  /** Сотрудники, которых можно привязать к менеджеру: те же, что и в настройках «Рабочих дней». */
  async listEmployeeOptions(): Promise<ContactEmployeeOption[]> {
    const users = await this.prisma.user.findMany({
      where: {
        isActive: true,
        role: { in: ADMIN_ROLES.filter((role) => role !== UserRole.SUPER_ADMIN) },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      select: {
        id: true,
        firstName: true,
        lastName: true,
        workDayTrackingEnabled: true,
        office: { select: { name: true } },
      },
    });
    return users.map((user) => ({
      id: user.id,
      firstName: user.firstName?.trim() || null,
      lastName: user.lastName?.trim() || null,
      name: [user.firstName?.trim(), user.lastName?.trim()].filter(Boolean).join(' '),
      officeName: user.office?.name ?? null,
      workDayTrackingEnabled: user.workDayTrackingEnabled,
    }));
  }

  /** Праздничные дни вперёд (сегодня и позже) — в админку контактов. */
  async listHolidays(): Promise<ContactHolidayItem[]> {
    const holidays = await this.prisma.workDayHoliday.findMany({
      where: { dateTo: { gte: getTodayDateInTimezone() } },
      orderBy: [{ dateFrom: 'asc' }, { dateTo: 'asc' }],
    });
    return holidays.map((holiday) => ({
      id: holiday.id,
      title: holiday.title,
      dateFrom: isoDate(holiday.dateFrom),
      dateTo: isoDate(holiday.dateTo),
    }));
  }

  /**
   * Салоны из базы — для ответа API. Дозагружаются графики офисов и данные «Рабочих дней»
   * (праздники, отпуска, согласованные заявки менеджеров) на сегодня и две недели вперёд —
   * одним запросом на все салоны. Вместе с ними — открытые рабочие дни менеджеров
   * с учётом времени: по ним на сайте кружок у имени менеджера.
   */
  async toApiSalons(
    items: SalonRecord[],
    options: { general?: GeneralWorkingHours },
  ): Promise<ContactSalonData[]> {
    const today = getTodayDateInTimezone();
    let offices = new Map<string, OfficeRecord>();
    let data = NO_SCHEDULE_DATA;
    let openWorkDayUserIds = new Set<string>();
    if (items.length > 0) {
      const officeIds = [
        ...new Set(items.map((item) => item.officeId).filter((id): id is string => Boolean(id))),
      ];
      // Заявки и отпуска — для графиков салонов и для рабочих дней менеджеров с учётом времени
      const employeeIds = [
        ...new Set(
          items.flatMap((item) =>
            item.managers.flatMap((manager) => (manager.user ? [manager.user.id] : [])),
          ),
        ),
      ];
      [offices, data, openWorkDayUserIds] = await Promise.all([
        officeIds.length
          ? this.prisma.office
              .findMany({ where: { id: { in: officeIds } }, select: OFFICE_WORK_SCHEDULE_SELECT })
              .then((rows) => new Map(rows.map((row) => [row.id, row])))
          : Promise.resolve(offices),
        this.loadScheduleData(employeeIds, today),
        this.loadOpenWorkDayUserIds(items, today),
      ]);
    }
    const ctx: ScheduleContext = {
      today,
      now: new Date(),
      general: options.general,
      offices,
      data,
      openWorkDayUserIds,
    };
    return items.map((item) => mapSalon(item, ctx));
  }

  /** Сотрудники с учётом времени, открывшие сегодняшний рабочий день и ещё не закрывшие его. */
  private async loadOpenWorkDayUserIds(items: SalonRecord[], today: Date): Promise<Set<string>> {
    const userIds = [
      ...new Set(
        items.flatMap((item) =>
          item.managers.flatMap((manager) =>
            manager.user?.workDayTrackingEnabled ? [manager.user.id] : [],
          ),
        ),
      ),
    ];
    if (userIds.length === 0) return new Set();
    const openDays = await this.prisma.workDay.findMany({
      where: { userId: { in: userIds }, workDate: today, status: WorkDayStatus.OPEN },
      select: { userId: true },
    });
    return new Set(openDays.map((day) => day.userId));
  }

  /** Данные «Рабочих дней»: настройки, праздники, отпуска и согласованные заявки сотрудников. */
  private async loadScheduleData(employeeIds: string[], today: Date): Promise<ScheduleData> {
    const [settingsRow, holidays, leaves, requests] = await Promise.all([
      this.prisma.workDaySettings.findUnique({
        where: { id: 'main' },
        select: { defaultGracePeriodMinutes: true, autoCloseHour: true, autoCloseMinute: true },
      }),
      // Праздники — на столько же дней вперёд, сколько ищем следующее открытие; для примечаний
      // к графику их отдельно отбирает upcomingHolidays (ближайшие дни)
      this.prisma.workDayHoliday.findMany({
        where: {
          dateFrom: { lte: addDaysUtc(today, SCHEDULE_LOOKAHEAD_DAYS) },
          dateTo: { gte: today },
        },
      }),
      employeeIds.length
        ? this.prisma.workDayLeave.findMany({
            where: {
              userId: { in: employeeIds },
              dateFrom: { lte: addDaysUtc(today, SCHEDULE_LOOKAHEAD_DAYS) },
              dateTo: { gte: today },
            },
          })
        : [],
      employeeIds.length
        ? this.prisma.workDayRequest.findMany({
            where: {
              userId: { in: employeeIds },
              status: WorkDayRequestStatus.APPROVED,
              requestDate: { lte: addDaysUtc(today, SCHEDULE_LOOKAHEAD_DAYS) },
              OR: [
                { requestDateTo: { gte: today } },
                { requestDateTo: null, requestDate: { gte: today } },
              ],
            },
          })
        : [],
    ]);
    return {
      settings: {
        defaultGracePeriodMinutes:
          settingsRow?.defaultGracePeriodMinutes ??
          DEFAULT_WORK_DAY_SETTINGS.defaultGracePeriodMinutes,
        autoCloseTime: autoCloseTime(settingsRow),
      },
      holidays,
      leaves,
      requests,
    };
  }
}
