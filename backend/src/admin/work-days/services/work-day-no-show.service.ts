import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, UserRole, WorkDayRequestStatus, WorkDayRequestType } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { WorkDayHolidaysService } from '../../../work-schedule/work-day-holidays.service';
import {
  type ResolvedDaySchedule,
  getTodayDateInTimezone,
  resolveDaySchedule,
  resolveNoShowDeadline,
} from '../../../work-schedule/work-day.utils';
import { WorkDayNotifyService } from './work-day-notify.service';

/** Проверка идёт каждую минуту: момент «начало + 60 минут» фиксируется не позже чем через минуту. */
const NO_SHOW_SWEEP_INTERVAL_MS = 60_000;

/**
 * Невыход на работу: раз в минуту проверяет, для кого из отслеживаемых сотрудников
 * рабочий день не открыт спустя 60 минут после ожидаемого начала. Событие
 * фиксируется в WorkDayNoShowEvent (один раз за день) и уходит в колокольчик,
 * push и внешние каналы учёта рабочего времени.
 *
 * Невыхода нет, если: выходной по графику или объявленный праздник, день открыт
 * (хоть и уже закрыт), согласованы выходной / больничный / отпуск, отмечен
 * отпуск или больничный. Согласованный «прийти попозже» переносит момент проверки
 * на согласованное время прихода.
 */
@Injectable()
export class WorkDayNoShowService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WorkDayNoShowService.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly workDayHolidays: WorkDayHolidaysService,
    private readonly workDayNotify: WorkDayNotifyService,
  ) {}

  onModuleInit() {
    void this.runNoShowSweep();
    this.timer = setInterval(() => void this.runNoShowSweep(), NO_SHOW_SWEEP_INTERVAL_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Проверка невыходов за сегодня; возвращает число созданных событий. */
  async runNoShowSweep(now = new Date()): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      return await this.sweep(now);
    } catch (error) {
      // Проверка повторяется каждую минуту: сбой (например, БД недоступна) не должен ронять процесс.
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Проверка невыходов на работу не удалась: ${message}`);
      return 0;
    } finally {
      this.running = false;
    }
  }

  private async sweep(now: Date): Promise<number> {
    const settings = await this.prisma.workDaySettings.findUnique({ where: { id: 'main' } });
    if (!settings?.isEnabled) return 0;

    const today = getTodayDateInTimezone();
    // В объявленный суперадмином праздник явка не требуется.
    if (await this.workDayHolidays.isHolidayDate(today)) return 0;

    const users = await this.prisma.user.findMany({
      where: {
        isActive: true,
        workDayTrackingEnabled: true,
        role: { in: settings.trackedRoles.filter((role) => role !== UserRole.SUPER_ADMIN) },
      },
      include: { office: true, workDaySchedulePeriods: true },
    });

    // Сначала отбираем по графику: до «начало + 60 минут» проверять нечего.
    const scheduleByUser = new Map<string, ResolvedDaySchedule>();
    const due: typeof users = [];
    for (const user of users) {
      const schedule = resolveDaySchedule(user, user.office, settings, today);
      scheduleByUser.set(user.id, schedule);
      if (resolveNoShowDeadline(now, today, schedule).isDue) due.push(user);
    }
    if (due.length === 0) return 0;

    const userIds = due.map((user) => user.id);
    const [openedDays, approvedRequests, leaves, notifiedDays] = await Promise.all([
      // Любая запись дня означает, что день был открыт (пусть и уже закрыт).
      this.prisma.workDay.findMany({
        where: { workDate: today, userId: { in: userIds } },
        select: { userId: true },
      }),
      this.prisma.workDayRequest.findMany({
        where: {
          userId: { in: userIds },
          status: WorkDayRequestStatus.APPROVED,
          OR: [
            { type: WorkDayRequestType.DAY_OFF, requestDate: today },
            { type: WorkDayRequestType.LATE_ARRIVAL, requestDate: today },
            // Больничный/отпуск за период: сегодня внутри запрошенного диапазона.
            {
              type: { in: [WorkDayRequestType.SICK_LEAVE, WorkDayRequestType.VACATION_LEAVE] },
              requestDate: { lte: today },
              requestDateTo: { gte: today },
            },
          ],
        },
        select: { userId: true, type: true, proposedEndTime: true },
      }),
      this.prisma.workDayLeave.findMany({
        where: { userId: { in: userIds }, dateFrom: { lte: today }, dateTo: { gte: today } },
        select: { userId: true },
      }),
      this.prisma.workDayNoShowEvent.findMany({
        where: { workDate: today, userId: { in: userIds } },
        select: { userId: true },
      }),
    ]);

    const exemptUserIds = new Set<string>();
    const agreedStartByUser = new Map<string, string>();
    for (const row of [...openedDays, ...leaves, ...notifiedDays]) {
      exemptUserIds.add(row.userId);
    }
    for (const request of approvedRequests) {
      // «Прийти попозже»: сотрудник ожидается к согласованному времени, а не к началу графика.
      if (request.type === WorkDayRequestType.LATE_ARRIVAL && request.proposedEndTime) {
        agreedStartByUser.set(request.userId, request.proposedEndTime);
      } else {
        exemptUserIds.add(request.userId);
      }
    }

    let created = 0;
    for (const user of due) {
      if (exemptUserIds.has(user.id)) continue;
      const schedule = scheduleByUser.get(user.id)!;
      const agreedStart = agreedStartByUser.get(user.id) ?? null;
      const noShow = resolveNoShowDeadline(now, today, schedule, agreedStart);
      if (!noShow.isDue) continue;

      const event = await this.createEvent(user.id, today, noShow.expectedStart);
      if (!event) continue;
      created += 1;

      try {
        await this.workDayNotify.onNoShowDetected({
          id: event.id,
          userId: user.id,
          workDate: today,
          scheduledStart: schedule.startTime,
          agreedStart,
        });
      } catch (error) {
        // Событие уже зафиксировано — сбой рассылки не должен мешать остальным сотрудникам.
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(`Уведомление о невыходе не отправлено (${user.id}): ${message}`);
      }
    }
    return created;
  }

  /** Создаёт событие невыхода; null — уже создано (повторная проверка или второй экземпляр сервера). */
  private async createEvent(userId: string, workDate: Date, expectedStart: string) {
    try {
      return await this.prisma.workDayNoShowEvent.create({
        data: { userId, workDate, expectedStart },
        select: { id: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return null;
      }
      throw error;
    }
  }
}
