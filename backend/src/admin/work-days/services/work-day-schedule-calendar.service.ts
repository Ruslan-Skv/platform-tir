import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { DEFAULT_WORK_DAY_SETTINGS } from '../../../work-schedule/work-day.constants';
import { OFFICE_WORK_SCHEDULE_SELECT } from '../../../work-schedule/work-day-schedule.helpers';
import { WorkDayHolidaysService } from '../../../work-schedule/work-day-holidays.service';
import { buildWorkDayCalendar, type WorkDayCalendar } from '../../../work-schedule/work-day.utils';

/**
 * Календари рабочих дней сотрудников по графику (для расчётов вне журнала рабочих дней —
 * например, дневной доли оклада): рабочий ли день на дату и сколько рабочих дней в месяце.
 */
@Injectable()
export class WorkDayScheduleCalendarService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly holidays: WorkDayHolidaysService,
  ) {}

  /**
   * Календари сотрудников на месяцы, в которые попадает диапазон [from, to]: график на дату
   * (индивидуальный период → график офиса), объявленные праздники — не рабочие.
   * Сотрудник без id в ответе — не найден (удалён).
   */
  async getCalendars(
    userIds: string[],
    from: Date,
    to: Date,
  ): Promise<Map<string, WorkDayCalendar>> {
    const calendars = new Map<string, WorkDayCalendar>();
    if (userIds.length === 0 || from > to) return calendars;
    // Число рабочих дней считается по всему месяцу — графики и праздники берём за целые месяцы
    const monthFrom = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1));
    const monthTo = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth() + 1, 0));
    const [settingsRow, users, holidayMap] = await Promise.all([
      this.prisma.workDaySettings.findUnique({ where: { id: 'main' } }),
      this.prisma.user.findMany({
        where: { id: { in: userIds } },
        select: {
          id: true,
          workDaySchedulePeriods: {
            where: {
              AND: [
                { OR: [{ dateTo: null }, { dateTo: { gte: monthFrom } }] },
                { OR: [{ dateFrom: null }, { dateFrom: { lte: monthTo } }] },
              ],
            },
          },
          office: { select: OFFICE_WORK_SCHEDULE_SELECT },
        },
      }),
      this.holidays.buildHolidayMap(monthFrom, monthTo),
    ]);
    const settings = settingsRow ?? DEFAULT_WORK_DAY_SETTINGS;
    const holidayDates = new Set(holidayMap.keys());
    for (const user of users) {
      calendars.set(
        user.id,
        buildWorkDayCalendar({ user, office: user.office, settings, holidays: holidayDates }),
      );
    }
    return calendars;
  }
}
