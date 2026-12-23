import { Injectable } from '@nestjs/common';
import { WorkDayCloseReason, WorkDayRequestStatus, WorkDayStatus } from '@prisma/client';
import { AdminBellPushService } from '../../../bell-push/admin-bell-push.service';
import { ExternalNotifyService } from '../../../external-notify/external-notify.service';
import { ExternalNotifySettingsService } from '../../../external-notify/external-notify-settings.service';
import { PrismaService } from '../../../database/prisma.service';
import { NO_SHOW_NOTIFY_DELAY_MINUTES } from '../../../work-schedule/work-day.constants';

export type WorkDayNotifyKind =
  | 'late'
  | 'early_leave'
  | 'auto_closed'
  | 'reported_close'
  | 'no_show'
  | 'day_off_request'
  | 'early_leave_request'
  | 'late_arrival_request'
  | 'sick_leave_request'
  | 'vacation_leave_request';

const KIND_LABELS: Record<WorkDayNotifyKind, string> = {
  late: 'Опоздание',
  early_leave: 'Ранний уход',
  auto_closed: 'Автозакрытие рабочего дня',
  reported_close: 'Закрытие с указанием времени ухода',
  no_show: 'Невыход на работу',
  day_off_request: 'Запрос выходного',
  early_leave_request: 'Запрос уйти пораньше',
  late_arrival_request: 'Запрос прийти попозже',
  sick_leave_request: 'Запрос больничного',
  vacation_leave_request: 'Запрос отпуска',
};

const NOTIFY_FIELD: Partial<
  Record<
    WorkDayNotifyKind,
    'notifiedLateAt' | 'notifiedEarlyLeaveAt' | 'notifiedAutoClosedAt' | 'notifiedReportedCloseAt'
  >
> = {
  late: 'notifiedLateAt',
  early_leave: 'notifiedEarlyLeaveAt',
  auto_closed: 'notifiedAutoClosedAt',
  reported_close: 'notifiedReportedCloseAt',
};

@Injectable()
export class WorkDayNotifyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly externalNotify: ExternalNotifyService,
    private readonly externalNotifySettings: ExternalNotifySettingsService,
    private readonly adminBellPush: AdminBellPushService,
  ) {}

  onWorkDayStarted(workDayId: string, lateMinutes: number): void {
    if (lateMinutes <= 0) return;
    void this.tryNotify('late', workDayId).catch(() => undefined);
  }

  onWorkDayClosed(workDay: {
    id: string;
    status: WorkDayStatus;
    closeReason: WorkDayCloseReason | null;
    earlyLeaveMinutes: number;
  }): void {
    if (workDay.status === WorkDayStatus.AUTO_CLOSED) {
      void this.tryNotify('auto_closed', workDay.id).catch(() => undefined);
      return;
    }
    if (workDay.closeReason === WorkDayCloseReason.REPORTED_NEXT_DAY) {
      void this.tryNotify('reported_close', workDay.id).catch(() => undefined);
      return;
    }
    if (workDay.earlyLeaveMinutes > 0) {
      void this.tryNotify('early_leave', workDay.id).catch(() => undefined);
    }
  }

  onRequestCreated(requestId: string): void {
    void this.notifyRequest(requestId).catch(() => undefined);
  }

  /**
   * Невыход на работу: рабочий день не открыт спустя 60 минут после ожидаемого начала.
   * Каналы рассылки — те же, что у остальных событий учёта рабочего времени.
   */
  async onNoShowDetected(event: {
    id: string;
    userId: string;
    workDate: Date;
    /** Начало дня по графику на дату («HH:mm»). */
    scheduledStart: string;
    /** Согласованное время прихода, если сотруднику разрешено прийти попозже. */
    agreedStart: string | null;
  }): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: event.userId },
      select: {
        firstName: true,
        lastName: true,
        email: true,
        role: true,
        office: { select: { name: true } },
      },
    });
    if (!user) return;

    const kindLabel = KIND_LABELS.no_show;
    const employeeName =
      [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || user.email;
    const workDateLabel = event.workDate.toLocaleDateString('ru-RU');
    const expectedStart = event.agreedStart ?? event.scheduledStart;
    const subject = `${kindLabel}: ${employeeName} (${workDateLabel})`;
    const text = [
      'Учёт рабочего времени',
      '',
      `Событие: ${kindLabel}`,
      `Дата: ${workDateLabel}`,
      `Сотрудник: ${employeeName}`,
      `Email: ${user.email}`,
      user.role ? `Роль: ${user.role}` : null,
      user.office?.name ? `Офис: ${user.office.name}` : null,
      `Начало рабочего дня по графику: ${event.scheduledStart}`,
      event.agreedStart ? `Согласовано прийти попозже к ${event.agreedStart}` : null,
      `Рабочий день не открыт спустя ${NO_SHOW_NOTIFY_DELAY_MINUTES} минут после ожидаемого начала.`,
      `Журнал: /admin/crm/work-days?userId=${event.userId}`,
    ]
      .filter(Boolean)
      .join('\n');

    const channels = await this.externalNotifySettings.getChannelsForEvent('work_day');
    await this.externalNotify.send(channels, {
      subject,
      text,
      replyTo: user.email,
      fromLabel: 'Учёт рабочего времени',
    });

    await this.adminBellPush.notify('work_day_no_show', {
      title: kindLabel,
      body: `${employeeName} · ${workDateLabel} · начало в ${expectedStart}`,
      url: `/admin/crm/work-days?userId=${event.userId}`,
      tag: `work-day-no-show-${event.userId}-${event.workDate.toISOString().slice(0, 10)}`,
    });
  }

  /**
   * Запрос согласован автоматически по настройкам автоудовлетворения:
   * суперадмин всё равно получает уведомление, но с пометкой об автосогласовании.
   */
  onRequestAutoApproved(requestId: string): void {
    void this.notifyRequest(requestId, { autoApproved: true }).catch(() => undefined);
  }

  /**
   * Ответ руководителя на запрос сотрудника: push-уведомление получает только автор запроса.
   */
  onRequestReviewed(request: {
    id: string;
    userId: string;
    type: 'DAY_OFF' | 'EARLY_LEAVE' | 'LATE_ARRIVAL' | 'SICK_LEAVE' | 'VACATION_LEAVE';
    status: WorkDayRequestStatus;
    requestDate: Date;
    requestDateTo: Date | null;
    proposedEndTime: string | null;
  }): void {
    if (
      request.status !== WorkDayRequestStatus.APPROVED &&
      request.status !== WorkDayRequestStatus.REJECTED
    ) {
      return;
    }
    const approved = request.status === WorkDayRequestStatus.APPROVED;
    const kindLabel =
      request.type === 'DAY_OFF'
        ? 'Запрос выходного'
        : request.type === 'EARLY_LEAVE'
          ? 'Запрос уйти пораньше'
          : request.type === 'SICK_LEAVE'
            ? 'Запрос больничного'
            : request.type === 'VACATION_LEAVE'
              ? 'Запрос отпуска'
              : 'Запрос прийти попозже';
    const workDateLabel = request.requestDate.toLocaleDateString('ru-RU');
    const periodLabel =
      request.requestDateTo && request.requestDateTo > request.requestDate
        ? ` — ${workDateLabel}–${request.requestDateTo.toLocaleDateString('ru-RU')}`
        : ` — ${workDateLabel}`;
    const timePart =
      request.proposedEndTime != null &&
      (request.type === 'EARLY_LEAVE' || request.type === 'LATE_ARRIVAL')
        ? ` ${request.type === 'LATE_ARRIVAL' ? 'к' : 'до'} ${request.proposedEndTime}`
        : '';

    void this.adminBellPush
      .notifyUsers([request.userId], 'work_day_request_review', {
        title: approved ? 'Запрос согласован' : 'Запрос отклонён',
        body: `${kindLabel}${timePart}${periodLabel}`,
        url: '/admin/crm/my-work-day',
        tag: `work-day-request-review-${request.id}`,
      })
      .catch(() => undefined);
  }

  private async notifyRequest(
    requestId: string,
    options: { autoApproved?: boolean } = {},
  ): Promise<void> {
    const request = await this.prisma.workDayRequest.findUnique({
      where: { id: requestId },
      include: {
        user: { select: { firstName: true, lastName: true, email: true, role: true } },
      },
    });
    if (!request) return;
    // Обычное уведомление уходит по ожидающему запросу, «авто» — по уже согласованному настройками.
    const expectedStatus = options.autoApproved
      ? WorkDayRequestStatus.APPROVED
      : WorkDayRequestStatus.PENDING;
    if (request.status !== expectedStatus) return;

    const kind: WorkDayNotifyKind =
      request.type === 'DAY_OFF'
        ? 'day_off_request'
        : request.type === 'EARLY_LEAVE'
          ? 'early_leave_request'
          : request.type === 'SICK_LEAVE'
            ? 'sick_leave_request'
            : request.type === 'VACATION_LEAVE'
              ? 'vacation_leave_request'
              : 'late_arrival_request';
    const employeeName =
      [request.user.firstName, request.user.lastName].filter(Boolean).join(' ').trim() ||
      request.user.email;
    const workDateLabel = request.requestDate.toLocaleDateString('ru-RU');
    const kindLabel = options.autoApproved
      ? `${KIND_LABELS[kind]} (автоудовлетворён)`
      : KIND_LABELS[kind];
    // Для больничного/отпуска на несколько дней показываем период «дата — дата».
    const rangeSuffix =
      request.requestDateTo && request.requestDateTo > request.requestDate
        ? ` — ${request.requestDateTo.toLocaleDateString('ru-RU')}`
        : '';
    const detailLine =
      request.type === 'EARLY_LEAVE' && request.proposedEndTime
        ? `Желаемое время ухода: ${request.proposedEndTime}`
        : request.type === 'LATE_ARRIVAL' && request.proposedEndTime
          ? `Желаемое время прихода: ${request.proposedEndTime}`
          : request.type === 'SICK_LEAVE'
            ? `Период больничного: ${workDateLabel}${rangeSuffix}`
            : request.type === 'VACATION_LEAVE'
              ? `Период отпуска: ${workDateLabel}${rangeSuffix}`
              : request.comment
                ? `Комментарий: ${request.comment}`
                : null;

    const subject = `${kindLabel}: ${employeeName} (${workDateLabel}${rangeSuffix})`;
    const text = [
      'Учёт рабочего времени',
      '',
      `Событие: ${kindLabel}`,
      options.autoApproved ? 'Статус: удовлетворён автоматически по настройкам' : null,
      `Дата: ${workDateLabel}${rangeSuffix}`,
      `Сотрудник: ${employeeName}`,
      `Email: ${request.user.email}`,
      request.user.role ? `Роль: ${request.user.role}` : null,
      detailLine,
      `Запросы: /admin/crm/work-day-requests`,
    ]
      .filter(Boolean)
      .join('\n');

    const channels = await this.externalNotifySettings.getChannelsForEvent('work_day');
    await this.externalNotify.send(channels, {
      subject,
      text,
      replyTo: request.user.email,
      fromLabel: 'Учёт рабочего времени',
    });

    const bodyParts = [employeeName, workDateLabel];
    if (rangeSuffix) {
      bodyParts.push(request.requestDateTo!.toLocaleDateString('ru-RU'));
    }
    if (
      (request.type === 'EARLY_LEAVE' || request.type === 'LATE_ARRIVAL') &&
      request.proposedEndTime
    ) {
      bodyParts.push(request.proposedEndTime);
    }

    await this.adminBellPush.notify('work_day', {
      title: kindLabel,
      body: bodyParts.join(' · '),
      url: `/admin/crm/work-day-requests?id=${request.id}`,
      tag: `work-day-request-${request.id}`,
    });
  }

  private async tryNotify(kind: WorkDayNotifyKind, workDayId: string): Promise<void> {
    const field = NOTIFY_FIELD[kind];
    if (!field) return;
    const claimed = await this.prisma.workDay.updateMany({
      where: { id: workDayId, [field]: null },
      data: { [field]: new Date() },
    });
    if (claimed.count === 0) return;

    const workDay = await this.prisma.workDay.findUnique({
      where: { id: workDayId },
      include: {
        user: { select: { firstName: true, lastName: true, email: true, role: true } },
        office: { select: { name: true } },
      },
    });
    if (!workDay) return;

    const employeeName =
      [workDay.user.firstName, workDay.user.lastName].filter(Boolean).join(' ').trim() ||
      workDay.user.email;
    const workDateLabel = workDay.workDate.toLocaleDateString('ru-RU');
    const kindLabel = KIND_LABELS[kind];
    const officeLine = workDay.office?.name ? `Офис: ${workDay.office.name}` : null;

    let detailLine: string | null = null;
    switch (kind) {
      case 'late':
        detailLine = `Опоздание: ${workDay.lateMinutes} мин.`;
        break;
      case 'early_leave':
        detailLine = `Ранний уход: ${workDay.earlyLeaveMinutes} мин.`;
        break;
      case 'auto_closed':
        detailLine = 'Рабочий день закрыт автоматически в конце смены.';
        break;
      case 'reported_close':
        detailLine = workDay.reportedEndAt
          ? `Указанное время ухода: ${workDay.reportedEndAt.toLocaleTimeString('ru-RU', {
              hour: '2-digit',
              minute: '2-digit',
            })}`
          : 'Сотрудник указал время ухода на следующий день.';
        break;
      default:
        break;
    }

    const subject = `${kindLabel}: ${employeeName} (${workDateLabel})`;
    const text = [
      'Учёт рабочего времени',
      '',
      `Событие: ${kindLabel}`,
      `Дата: ${workDateLabel}`,
      `Сотрудник: ${employeeName}`,
      `Email: ${workDay.user.email}`,
      workDay.user.role ? `Роль: ${workDay.user.role}` : null,
      officeLine,
      detailLine,
      `Журнал: /admin/crm/work-days?userId=${workDay.userId}`,
    ]
      .filter(Boolean)
      .join('\n');

    const channels = await this.externalNotifySettings.getChannelsForEvent('work_day');
    await this.externalNotify.send(channels, {
      subject,
      text,
      replyTo: workDay.user.email,
      fromLabel: 'Учёт рабочего времени',
    });

    const bodyParts = [employeeName, workDateLabel];
    if (kind === 'late') bodyParts.push(`+${workDay.lateMinutes} мин`);
    if (kind === 'early_leave') bodyParts.push(`−${workDay.earlyLeaveMinutes} мин`);

    await this.adminBellPush.notify('work_day', {
      title: kindLabel,
      body: bodyParts.join(' · '),
      url: `/admin/crm/work-days?userId=${workDay.userId}`,
      tag: `work-day-${kind}-${workDayId}`,
    });
  }
}
