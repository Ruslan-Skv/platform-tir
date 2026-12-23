import { Injectable } from '@nestjs/common';
import {
  UserRole,
  WorkDayCloseReason,
  WorkDayExcuseKind,
  WorkDayLeaveType,
  WorkDayRequestStatus,
  WorkDayRequestType,
  WorkDayStatus,
  type WorkDay,
  type WorkDayAbsence,
  type WorkDayRequest,
} from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { DEFAULT_WORK_DAY_SETTINGS } from '../../../work-schedule/work-day.constants';
import { WorkDayHolidaysService } from '../../../work-schedule/work-day-holidays.service';
import {
  getTodayDateInTimezone,
  isWorkDayPeriodRequestType,
  resolveDaySchedule,
} from '../../../work-schedule/work-day.utils';
import {
  type ApprovedDayOffRequestRow,
  type WorkDayExcuseBadge,
  type WorkDayHolidayMarker,
  type WorkDayLeaveMarker,
  type WorkDayJournalListRow,
  type WorkDayJournalRow,
  type WorkDayJournalUser,
  type WorkDayLeaveRow,
  type WorkDayRequestBadge,
  buildDayOffRow,
  buildHolidayDayOffRow,
  buildLeaveRow,
  buildScheduleDayOffRow,
  buildTruancyRow,
  dateKey,
} from './work-day-journal-rows';

export type {
  ApprovedDayOffRequestRow,
  ScheduleJournalUser,
  WorkDayDayOffRow,
  WorkDayExcuseBadge,
  WorkDayJournalListRow,
  WorkDayJournalRow,
  WorkDayJournalUser,
  WorkDayLeaveMarker,
  WorkDayLeaveRow,
  WorkDayRequestBadge,
  WorkDayTruancyRow,
} from './work-day-journal-rows';

export type WorkDayJournalParams = {
  dateFrom?: string;
  dateTo?: string;
  officeId?: string;
  userId?: string;
};

function toRequestBadge(row: WorkDayRequest): WorkDayRequestBadge {
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    requestDate: dateKey(row.requestDate),
    requestDateTo: row.requestDateTo ? dateKey(row.requestDateTo) : null,
    proposedEndTime: row.proposedEndTime,
    comment: row.comment,
    createdAt: row.createdAt,
  };
}

function toExcuseBadge(row: {
  id: string;
  kind: WorkDayExcuseKind;
  comment: string | null;
  createdAt: Date;
}): WorkDayExcuseBadge {
  return { id: row.id, kind: row.kind, comment: row.comment, createdAt: row.createdAt };
}

function excuseKindsOf(row: { excuses?: WorkDayExcuseBadge[] }): Set<WorkDayExcuseKind> {
  return new Set((row.excuses ?? []).map((excuse) => excuse.kind));
}

/** Сводка личного журнала сотрудника за период. */
export type WorkDayMySummary = {
  totalDays: number;
  lateDays: number;
  earlyLeaveDays: number;
  autoClosedDays: number;
  totalAbsenceMinutes: number;
  approvedDayOffDays: number;
  /** Выходные по графику без явки (субботы/воскресенья и т.п.). */
  scheduleDayOffDays: number;
  /** Прогулы: рабочие дни по графику без явки и без согласованного выходного. */
  truancyDays: number;
  /** Нерабочие дни, объявленные суперадмином (праздники). */
  holidayDays: number;
  /** Выходы на работу в свой выходной по графику. */
  dayOffWorkDays: number;
  /** Дни отпуска, отмеченного руководителем. */
  vacationDays: number;
  /** Дни больничного, отмеченного руководителем. */
  sickDays: number;
};

/**
 * Обогащение журнала рабочего времени: прикрепляет к строкам запросы
 * (выходной / уйти пораньше / прийти попозже) и добавляет отдельные строки
 * за выходные дни без явки — как согласованные, так и обычные по графику.
 */
@Injectable()
export class WorkDayJournalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workDayHolidays: WorkDayHolidaysService,
  ) {}

  /** Сводка «Моего рабочего дня»: выходные, отпуска и прогулы не считаются рабочими днями. */
  summarizeMyRows(rows: WorkDayJournalListRow[]): WorkDayMySummary {
    const records = rows.filter(
      (r): r is WorkDayJournalRow =>
        r.dayOffOnly !== true && r.truancyOnly !== true && r.leaveOnly !== true,
    );
    const approvedDayOffDays = rows.filter(
      (r) => r.dayOffOnly === true && r.bySchedule !== true && r.byHoliday !== true,
    ).length;
    const holidayDays = rows.filter((r) => r.dayOffOnly === true && r.byHoliday === true).length;
    const scheduleDayOffDays = rows.filter(
      (r) => r.dayOffOnly === true && r.bySchedule === true,
    ).length;
    const truancyDays = rows.filter((r) => r.truancyOnly === true).length;
    const leaveRows = rows.filter((r): r is WorkDayLeaveRow => r.leaveOnly === true);
    const now = Date.now();
    const totalAbsenceMinutes = records.reduce(
      (sum, row) =>
        sum +
        row.absences.reduce((s, a) => {
          const end = a.endedAt ? a.endedAt.getTime() : now;
          return s + (end - a.startedAt.getTime()) / 60_000;
        }, 0),
      0,
    );
    return {
      totalDays: records.length,
      lateDays: records.filter((r) => r.lateMinutes > 0).length,
      earlyLeaveDays: records.filter((r) => r.earlyLeaveMinutes > 0).length,
      autoClosedDays: records.filter((r) => r.status === WorkDayStatus.AUTO_CLOSED).length,
      totalAbsenceMinutes: Math.round(totalAbsenceMinutes),
      approvedDayOffDays,
      scheduleDayOffDays,
      truancyDays,
      holidayDays,
      dayOffWorkDays: records.filter((r) => r.isDayOffWork).length,
      vacationDays: leaveRows.filter((r) => r.leaveType === WorkDayLeaveType.VACATION).length,
      sickDays: leaveRows.filter((r) => r.leaveType === WorkDayLeaveType.SICK).length,
    };
  }

  /**
   * Скрывает прощённые нарушения от сотрудника («Мой рабочий день»):
   * опоздание и ранний уход обнуляются, автозакрытие показывается обычным
   * закрытием дня, строка прощённого прогула убирается совсем. Пометки
   * «прощено» остаются только в журнале суперадмина, поэтому поле excuses
   * из ответа также удаляется.
   */
  sanitizeRowsForEmployee(rows: WorkDayJournalListRow[]): WorkDayJournalListRow[] {
    const visible: WorkDayJournalListRow[] = [];
    for (const row of rows) {
      const kinds = excuseKindsOf(row);
      const rest: WorkDayJournalListRow = { ...row };
      delete rest.excuses;
      if (rest.truancyOnly === true && kinds.has('TRUANCY')) continue;
      if (rest.truancyOnly === true || rest.dayOffOnly === true || rest.leaveOnly === true) {
        visible.push(rest);
        continue;
      }
      visible.push(this.sanitizeRecordForEmployee(rest, kinds));
    }
    return visible;
  }

  /** Запись рабочего дня без прощённых нарушений — для «Моего рабочего дня». */
  sanitizeRecordForEmployee<T extends WorkDay>(record: T, kinds: Set<WorkDayExcuseKind>): T {
    return {
      ...record,
      lateMinutes: kinds.has('LATE') ? 0 : record.lateMinutes,
      earlyLeaveMinutes: kinds.has('EARLY_LEAVE') ? 0 : record.earlyLeaveMinutes,
      status:
        kinds.has('AUTO_CLOSE') && record.status === WorkDayStatus.AUTO_CLOSED
          ? WorkDayStatus.CLOSED
          : record.status,
      closeReason:
        kinds.has('AUTO_CLOSE') && record.closeReason === WorkDayCloseReason.AUTO_AT_DEADLINE
          ? null
          : record.closeReason,
      autoClosedAt: kinds.has('AUTO_CLOSE') ? null : record.autoClosedAt,
    };
  }

  /** Виды прощённых нарушений сотрудника по датам — для санитизации «Моего рабочего дня». */
  async excuseKindsForUser(
    userId: string,
    dates: Date[],
  ): Promise<Map<string, Set<WorkDayExcuseKind>>> {
    if (dates.length === 0) return new Map();
    const rows = await this.prisma.workDayExcuse.findMany({
      where: { userId, workDate: { in: dates } },
      select: { workDate: true, kind: true },
    });
    const map = new Map<string, Set<WorkDayExcuseKind>>();
    for (const row of rows) {
      const key = dateKey(row.workDate);
      const kinds = map.get(key) ?? new Set<WorkDayExcuseKind>();
      kinds.add(row.kind);
      map.set(key, kinds);
    }
    return map;
  }

  async attachRequests(
    records: Array<
      WorkDay & {
        user: WorkDayJournalUser;
        office: { id: string; name: string } | null;
        absences: WorkDayAbsence[];
      }
    >,
    params: WorkDayJournalParams,
  ): Promise<WorkDayJournalListRow[]> {
    const bounds = {
      from: params.dateFrom
        ? new Date(params.dateFrom)
        : records.reduce<Date | null>(
            (min, r) => (!min || r.workDate < min ? r.workDate : min),
            null,
          ),
      to: params.dateTo
        ? new Date(params.dateTo)
        : records.reduce<Date | null>(
            (max, r) => (!max || r.workDate > max ? r.workDate : max),
            null,
          ),
    };
    if (!bounds.from && !params.dateFrom && !params.dateTo && records.length === 0) {
      return records.map((r) => ({ ...r, requests: [] as WorkDayRequestBadge[] }));
    }

    const requestWhere: {
      status: { in: WorkDayRequestStatus[] };
      AND?: object[];
      userId?: string;
      user?: { officeId?: string };
    } = {
      status: { in: [WorkDayRequestStatus.APPROVED, WorkDayRequestStatus.PENDING] },
    };
    if (bounds.from || bounds.to) {
      // Больничный и отпуск запрашиваются за период — берём запросы, пересекающие окно журнала.
      const and: object[] = [];
      if (bounds.to) and.push({ requestDate: { lte: bounds.to } });
      if (bounds.from) {
        and.push({
          OR: [
            { requestDateTo: { gte: bounds.from } },
            { requestDateTo: null, requestDate: { gte: bounds.from } },
          ],
        });
      }
      requestWhere.AND = and;
    }
    if (params.userId) requestWhere.userId = params.userId;
    if (params.officeId) requestWhere.user = { officeId: params.officeId };

    const requestRows = await this.prisma.workDayRequest.findMany({
      where: requestWhere,
      include: {
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            role: true,
            officeId: true,
            office: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: [{ requestDate: 'desc' }, { createdAt: 'desc' }],
    });

    const requestsByKey = new Map<string, WorkDayRequestBadge[]>();
    for (const row of requestRows) {
      const badge = toRequestBadge(row);
      // Больничный за период помечаем бейджем каждый день периода внутри окна журнала.
      for (const key of this.requestBadgeKeys(row, bounds)) {
        const list = requestsByKey.get(key) ?? [];
        list.push(badge);
        requestsByKey.set(key, list);
      }
    }

    // Прощённые нарушения: прикрепляются к строкам журнала (записям и прогулам),
    // чтобы журнал суперадмина показывал пометку «прощено», а «Мой рабочий день»
    // мог скрыть прощённые нарушения от сотрудника.
    const excuseByKey = await this.buildExcuseMap(bounds.from, bounds.to, params);

    const enrichedRows: WorkDayJournalListRow[] = records.map((record) => ({
      ...record,
      requests: requestsByKey.get(`${record.userId}|${dateKey(record.workDate)}`) ?? [],
      excuses: excuseByKey.get(`${record.userId}|${dateKey(record.workDate)}`) ?? [],
    }));

    const recordKeys = new Set(
      records.map((record) => `${record.userId}|${dateKey(record.workDate)}`),
    );
    const approvedDayOffKeys = new Set<string>();
    for (const [key, badges] of requestsByKey) {
      if (
        badges.some(
          (b) =>
            b.type === WorkDayRequestType.DAY_OFF && b.status === WorkDayRequestStatus.APPROVED,
        )
      ) {
        approvedDayOffKeys.add(key);
      }
    }
    const approvedDayOffRows = requestRows.filter(
      (row) =>
        row.type === WorkDayRequestType.DAY_OFF && row.status === WorkDayRequestStatus.APPROVED,
    );

    await this.appendScheduleDayRows(enrichedRows, {
      params,
      recordKeys,
      approvedDayOffKeys,
      approvedDayOffRows,
      requestsByKey,
      excuseByKey,
    });

    return enrichedRows;
  }

  /**
   * Ключи строк журнала для бейджа запроса: дата запроса, а для больничного/отпуска
   * за период — каждый день периода, попадающий в окно журнала.
   */
  private requestBadgeKeys(
    row: Pick<WorkDayRequest, 'userId' | 'type' | 'requestDate' | 'requestDateTo'>,
    bounds: { from: Date | null; to: Date | null },
  ): string[] {
    if (!isWorkDayPeriodRequestType(row.type) || !row.requestDateTo) {
      return [`${row.userId}|${dateKey(row.requestDate)}`];
    }
    const from = bounds.from && bounds.from > row.requestDate ? bounds.from : row.requestDate;
    const to = bounds.to && bounds.to < row.requestDateTo ? bounds.to : row.requestDateTo;
    const keys: string[] = [];
    for (let d = new Date(from); d <= to; d.setUTCDate(d.getUTCDate() + 1)) {
      keys.push(`${row.userId}|${dateKey(d)}`);
    }
    return keys;
  }

  /**
   * Дни без явки по графику сотрудника (общему или индивидуальному):
   * дни отпуска/больничного — строки «Отпуск»/«Больничный» (перекрывают прогул и выходной),
   * прошедшие рабочие дни без записи и без согласованного выходного — «прогул»,
   * остальные нерабочие дни по графику — строки «выходной».
   */
  private async appendScheduleDayRows(
    rows: WorkDayJournalListRow[],
    ctx: {
      params: WorkDayJournalParams;
      recordKeys: Set<string>;
      approvedDayOffKeys: Set<string>;
      approvedDayOffRows: ApprovedDayOffRequestRow[];
      requestsByKey: Map<string, WorkDayRequestBadge[]>;
      excuseByKey: Map<string, WorkDayExcuseBadge[]>;
    },
  ): Promise<void> {
    const settingsRow = await this.prisma.workDaySettings.findUnique({ where: { id: 'main' } });
    const settings = settingsRow ?? DEFAULT_WORK_DAY_SETTINGS;
    if (!settings.isEnabled) {
      // Согласованные выходные добавляем и при выключенном учёте: они не зависят от расписания.
      this.pushApprovedDayOffRows(rows, ctx, null);
      return;
    }

    const today = getTodayDateInTimezone();
    // Прогул фиксируем только по полностью прошедшим дням (сегодня ещё не закончился);
    // выходные по графику показываем и на сегодня, и на будущие даты периода.
    const lastMissedDate = new Date(today.getTime() - 24 * 60 * 60 * 1000);
    const requestedFrom = ctx.params.dateFrom ? new Date(ctx.params.dateFrom) : null;
    const requestedTo = ctx.params.dateTo ? new Date(ctx.params.dateTo) : null;
    const recordsFrom = rows.reduce<Date | null>(
      (min, r) => (!min || r.workDate < min ? r.workDate : min),
      null,
    );
    const from =
      requestedFrom ?? recordsFrom ?? new Date(lastMissedDate.getTime() - 29 * 24 * 60 * 60 * 1000);
    const to = requestedTo ?? today;
    if (from > to) {
      this.pushApprovedDayOffRows(rows, ctx, null);
      return;
    }

    const leaveByUserDate = await this.buildLeaveMap(from, to, ctx.params);
    // Объявленные суперадмином нерабочие дни (праздники) действуют на всех:
    // важнее согласованного выходного и графика, но отпуск/больничный перекрывают их.
    const holidayByDate = await this.workDayHolidays.buildHolidayMap(from, to);
    // Отпуск/больничный важнее согласованного выходного: строка за дату будет одна.
    this.pushApprovedDayOffRows(rows, ctx, leaveByUserDate, holidayByDate);

    const users = await this.prisma.user.findMany({
      where: {
        isActive: true,
        workDayTrackingEnabled: true,
        role: { in: settings.trackedRoles.filter((r) => r !== UserRole.SUPER_ADMIN) },
        ...(ctx.params.userId ? { id: ctx.params.userId } : {}),
        ...(ctx.params.officeId ? { officeId: ctx.params.officeId } : {}),
      },
      include: {
        office: true,
        // Индивидуальные графики — только периоды, пересекающие окно журнала
        workDaySchedulePeriods: {
          where: {
            AND: [
              { OR: [{ dateTo: null }, { dateTo: { gte: from } }] },
              { OR: [{ dateFrom: null }, { dateFrom: { lte: to } }] },
            ],
          },
        },
      },
    });

    for (const user of users) {
      for (let date = new Date(from); date <= to; date = new Date(date.getTime() + 86_400_000)) {
        const key = `${user.id}|${dateKey(date)}`;
        if (ctx.recordKeys.has(key)) continue;
        const leave = leaveByUserDate.get(key);
        if (leave) {
          rows.push(buildLeaveRow(user, date, leave));
          continue;
        }
        const holiday = holidayByDate.get(dateKey(date));
        if (holiday) {
          rows.push(buildHolidayDayOffRow(user, date, holiday));
          continue;
        }
        if (ctx.approvedDayOffKeys.has(key)) continue;
        // Рабочий ли этот день — по графику, действовавшему на саму дату, а не по текущему.
        const schedule = resolveDaySchedule(user, user.office, settings, date);
        if (schedule.isWorkDay) {
          if (date > lastMissedDate) continue;
          rows.push(
            buildTruancyRow(
              user,
              date,
              ctx.requestsByKey.get(key) ?? [],
              ctx.excuseByKey.get(key) ?? [],
            ),
          );
        } else {
          rows.push(buildScheduleDayOffRow(user, date, ctx.requestsByKey.get(key) ?? []));
        }
      }
    }
  }

  /**
   * Прощённые нарушения за период: ключ «userId|дата» → карточки прощений.
   * Диапазон расширяется до сегодняшнего дня: синтетические строки (прогулы)
   * строятся по графику вплоть до вчера, даже если записи заканчиваются раньше.
   */
  private async buildExcuseMap(
    from: Date | null,
    to: Date | null,
    params: WorkDayJournalParams,
  ): Promise<Map<string, WorkDayExcuseBadge[]>> {
    const today = getTodayDateInTimezone();
    const effectiveTo = !to || to.getTime() < today.getTime() ? today : to;
    const excuses = await this.prisma.workDayExcuse.findMany({
      where: {
        workDate: {
          ...(from ? { gte: from } : {}),
          lte: effectiveTo,
        },
        ...(params.userId ? { userId: params.userId } : {}),
        ...(params.officeId ? { user: { officeId: params.officeId } } : {}),
      },
      orderBy: { createdAt: 'asc' },
    });
    const map = new Map<string, WorkDayExcuseBadge[]>();
    for (const excuse of excuses) {
      const key = `${excuse.userId}|${dateKey(excuse.workDate)}`;
      const list = map.get(key) ?? [];
      list.push(toExcuseBadge(excuse));
      map.set(key, list);
    }
    return map;
  }

  /** Отпуска/больничные за период: ключ «userId|дата» → отметка. */
  private async buildLeaveMap(
    from: Date,
    to: Date,
    params: WorkDayJournalParams,
  ): Promise<Map<string, WorkDayLeaveMarker>> {
    const leaves = await this.prisma.workDayLeave.findMany({
      where: {
        dateFrom: { lte: to },
        dateTo: { gte: from },
        ...(params.userId ? { userId: params.userId } : {}),
        ...(params.officeId ? { user: { officeId: params.officeId } } : {}),
      },
    });
    const map = new Map<string, WorkDayLeaveMarker>();
    for (const leave of leaves) {
      const start = leave.dateFrom < from ? from : new Date(leave.dateFrom);
      const end = leave.dateTo > to ? to : new Date(leave.dateTo);
      for (let date = new Date(start); date <= end; date = new Date(date.getTime() + 86_400_000)) {
        map.set(`${leave.userId}|${dateKey(date)}`, leave);
      }
    }
    return map;
  }

  private pushApprovedDayOffRows(
    rows: WorkDayJournalListRow[],
    ctx: {
      recordKeys: Set<string>;
      approvedDayOffRows: ApprovedDayOffRequestRow[];
    },
    leaveByUserDate: Map<string, WorkDayLeaveMarker> | null,
    holidayByDate: Map<string, WorkDayHolidayMarker> | null = null,
  ): void {
    for (const row of ctx.approvedDayOffRows) {
      const badge = toRequestBadge(row);
      const key = `${row.userId}|${badge.requestDate}`;
      if (ctx.recordKeys.has(key)) continue;
      if (leaveByUserDate?.has(key)) continue;
      // В праздник согласованный выходной не нужен — день и так нерабочий.
      if (holidayByDate?.has(badge.requestDate)) continue;
      ctx.recordKeys.add(key);
      rows.push(buildDayOffRow(row, badge));
    }
  }
}
