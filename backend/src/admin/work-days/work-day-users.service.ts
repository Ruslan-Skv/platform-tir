import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { ADMIN_ROLES } from '../../common/config/admin-roles.config';
import { UpdateUserWorkScheduleDto, WorkDaySchedulePeriodDto } from './dto/work-day.dto';
import {
  type WeeklySchedule,
  normalizeWeeklySchedule,
} from '../../work-schedule/weekly-schedule.types';
import {
  findSchedulePeriodsOverlap,
  parseIsoDateOrNull,
  validateWeeklyScheduleShape,
} from '../../work-schedule/work-day.utils';
import { USER_WORK_SCHEDULE_SELECT } from '../../work-schedule/work-day-schedule.helpers';

type PreparedPeriod = {
  id?: string;
  dateFrom: Date | null;
  dateTo: Date | null;
  weeklySchedule: WeeklySchedule;
};

function periodLabel(dateFrom: Date | null): string {
  return dateFrom ? `с ${dateFrom.toISOString().slice(0, 10)}` : 'с начала учёта';
}

/**
 * Индивидуальные настройки учёта рабочего времени сотрудников:
 * периоды индивидуального графика, привязка к офису, включение трекинга.
 * Отдельный справочник для суперадмина на странице настроек.
 */
@Injectable()
export class WorkDayUsersService {
  constructor(private readonly prisma: PrismaService) {}

  async updateUserWorkSchedule(userId: string, dto: UpdateUserWorkScheduleDto, actorId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) {
      throw new NotFoundException('Пользователь не найден');
    }
    const data: Record<string, unknown> = {};
    if (dto.officeId !== undefined) data.officeId = dto.officeId;
    if (dto.workDayTrackingEnabled !== undefined) {
      data.workDayTrackingEnabled = dto.workDayTrackingEnabled;
    }
    return this.prisma.$transaction(async (tx) => {
      if (dto.workDaySchedulePeriods !== undefined) {
        await this.syncSchedulePeriods(tx, userId, dto.workDaySchedulePeriods, actorId);
      }
      return tx.user.update({
        where: { id: userId },
        data,
        select: USER_WORK_SCHEDULE_SELECT,
      });
    });
  }

  /**
   * Полная синхронизация периодов сотрудника: переданный список заменяет существующий
   * (периоды без id создаются, с id обновляются, отсутствующие удаляются).
   */
  private async syncSchedulePeriods(
    tx: Prisma.TransactionClient,
    userId: string,
    input: WorkDaySchedulePeriodDto[],
    actorId: string,
  ): Promise<void> {
    const settingsRow = await tx.workDaySettings.findUnique({ where: { id: 'main' } });
    const defaultGrace = settingsRow?.defaultGracePeriodMinutes ?? 10;
    const existing = await tx.workDayUserSchedulePeriod.findMany({
      where: { userId },
      select: { id: true },
    });
    const existingIds = new Set(existing.map((period) => period.id));

    const prepared: PreparedPeriod[] = [];
    for (const [index, dto] of input.entries()) {
      const position = `Период графика №${index + 1}`;
      let dateFrom: Date | null;
      let dateTo: Date | null;
      try {
        dateFrom = parseIsoDateOrNull(dto.dateFrom);
        dateTo = parseIsoDateOrNull(dto.dateTo);
      } catch (e) {
        throw new BadRequestException(
          `${position}: ${e instanceof Error ? e.message : 'некорректная дата'}`,
        );
      }
      if (dateFrom && dateTo && dateTo < dateFrom) {
        throw new BadRequestException(
          `${position}: дата окончания (${dto.dateTo}) раньше даты начала (${dto.dateFrom})`,
        );
      }
      if (dto.id && !existingIds.has(dto.id)) {
        throw new BadRequestException(`${position}: период не найден у этого сотрудника`);
      }
      const shapeError = validateWeeklyScheduleShape(dto.weeklySchedule);
      if (shapeError) {
        throw new BadRequestException(`${position}: ${shapeError}`);
      }
      prepared.push({
        id: dto.id,
        dateFrom,
        dateTo,
        weeklySchedule: normalizeWeeklySchedule(dto.weeklySchedule, {
          workDayStartTime: '09:00',
          workDayEndTime: '18:00',
          workDaysOfWeek: [1, 2, 3, 4, 5],
          gracePeriodMinutes: defaultGrace,
        }),
      });
    }

    const overlap = findSchedulePeriodsOverlap(prepared);
    if (overlap) {
      const [first, second] = overlap;
      throw new BadRequestException(
        `Периоды графика пересекаются: ${periodLabel(first.dateFrom)} и ${periodLabel(second.dateFrom)}`,
      );
    }

    const keptIds = prepared.map((period) => period.id).filter((id): id is string => Boolean(id));
    await tx.workDayUserSchedulePeriod.deleteMany({
      where: keptIds.length > 0 ? { userId, id: { notIn: keptIds } } : { userId },
    });
    for (const period of prepared) {
      const data = {
        dateFrom: period.dateFrom,
        dateTo: period.dateTo,
        weeklySchedule: period.weeklySchedule as unknown as Prisma.InputJsonValue,
      };
      if (period.id) {
        await tx.workDayUserSchedulePeriod.update({ where: { id: period.id }, data });
      } else {
        await tx.workDayUserSchedulePeriod.create({
          data: { ...data, userId, createdById: actorId },
        });
      }
    }
  }

  async listTrackedUsers() {
    return this.prisma.user.findMany({
      where: {
        isActive: true,
        role: { in: ADMIN_ROLES.filter((r) => r !== UserRole.SUPER_ADMIN) },
      },
      select: USER_WORK_SCHEDULE_SELECT,
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });
  }
}
