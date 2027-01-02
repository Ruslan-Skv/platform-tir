import type {
  AdminBellInstallerAdvanceSheetNotification,
  AdminBellRemoteHelpNotification,
  AdminNotificationsSettings,
} from '@/shared/api/admin-notifications';
import type { AdminReview } from '@/shared/api/admin-reviews';
import type { AdminSupportConversation } from '@/shared/api/admin-support';
import type { LeadSource, UnifiedLeadItem } from '@/shared/api/crm/admin-leads';
import { LEAD_SOURCES } from '@/shared/api/crm/admin-leads';
import { canReceiveWorkDayNoShow } from '@/shared/config/admin-roles';

export type AdminBellNotificationType =
  | 'review'
  | 'order'
  | 'support'
  | 'form'
  | 'quizMebel'
  | 'quizRemont'
  | 'knowledgeFeedback'
  | 'siteFeedback'
  | 'knowledgeTraining'
  | 'workDays'
  | 'workDayNoShow'
  | 'myWorkDayRequests'
  | 'waybills'
  | 'installationSchedules'
  | 'repairSchedules'
  | 'furnitureSchedules'
  | 'measurements'
  | 'contractSigning'
  | 'paymentLink'
  | 'contractConcluded'
  | 'incassations'
  | 'installerAdvanceSheets'
  | 'salesTotals'
  | 'calendar'
  | 'meetings'
  | 'messenger'
  | 'kanban'
  | 'remoteHelp';

export type AdminBellTrainingNotification = {
  id: string;
  kind: 'video_completed' | 'study_completed' | 'quiz_passed';
  kindLabel: string;
  materialId: string;
  materialTitle: string;
  userId: string;
  userName: string;
  scorePercent: number | null;
  occurredAt: string;
};

export type AdminBellWorkDayNotification = {
  id: string;
  kind:
    | 'late'
    | 'early_leave'
    | 'auto_closed'
    | 'reported_close'
    | 'day_off_request'
    | 'early_leave_request'
    | 'late_arrival_request'
    | 'sick_leave_request'
    | 'vacation_leave_request';
  kindLabel: string;
  workDayId: string | null;
  requestId?: string | null;
  userId: string;
  userName: string;
  workDate: string;
  /** Конец периода больничного/отпуска (для остальных событий — null). */
  requestDateTo?: string | null;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  occurredAt: string;
};

export type AdminBellWorkDayNoShowNotification = {
  id: string;
  userId: string;
  userName: string;
  workDate: string;
  /** Ожидаемое начало рабочего дня («HH:mm»): по графику или согласованное. */
  expectedStart: string;
  occurredAt: string;
};

export type AdminBellWorkDayRequestReviewNotification = {
  id: string;
  requestId: string;
  status: 'approved' | 'rejected';
  requestType: 'DAY_OFF' | 'EARLY_LEAVE' | 'LATE_ARRIVAL' | 'SICK_LEAVE' | 'VACATION_LEAVE';
  requestTypeLabel: string;
  workDate: string;
  /** Конец периода больничного/отпуска (для остальных типов — null). */
  requestDateTo: string | null;
  proposedEndTime: string | null;
  reviewComment: string | null;
  reviewedAt: string;
};

export type AdminBellWaybillNotification = {
  id: string;
  kind: 'created' | 'updated' | 'completed' | 'failed';
  kindLabel: string;
  waybillTaskId: string;
  title: string;
  message: string;
  href: string;
  occurredAt: string;
};

export type AdminBellInstallationScheduleNotification = {
  id: string;
  kind: 'created' | 'updated' | 'completed' | 'failed';
  kindLabel: string;
  installationScheduleId: string;
  title: string;
  message: string;
  href: string;
  occurredAt: string;
};

export type AdminBellRepairScheduleNotification = {
  id: string;
  kind: 'created' | 'updated' | 'status_changed' | 'entry_added';
  kindLabel: string;
  repairScheduleProjectId: string;
  title: string;
  message: string;
  href: string;
  occurredAt: string;
};

export type AdminBellFurnitureScheduleNotification = {
  id: string;
  kind: 'created' | 'updated' | 'status_changed' | 'entry_added';
  kindLabel: string;
  furnitureScheduleProjectId: string;
  title: string;
  message: string;
  href: string;
  occurredAt: string;
};

export type AdminBellMeasurementNotification = {
  id: string;
  kind: 'created' | 'completed' | 'cancelled' | 'converted';
  kindLabel: string;
  measurementId: string;
  title: string;
  message: string;
  href: string;
  occurredAt: string;
};

export type AdminBellIncassationNotification = {
  id: string;
  incassationId: string;
  title: string;
  message: string;
  href: string;
  occurredAt: string;
};

export type AdminBellSalesTotalsNotification = {
  id: string;
  periodMonth: string;
  millions: number;
  title: string;
  message: string;
  href: string;
  occurredAt: string;
};

export type AdminBellCalendarNotification = {
  id: string;
  kind: 'created';
  kindLabel: string;
  calendarEventId: string;
  title: string;
  message: string;
  href: string;
  occurredAt: string;
};

export type AdminBellMeetingsNotification = {
  id: string;
  kind: 'created' | 'started' | 'cancelled' | 'reminder';
  kindLabel: string;
  meetingId: string;
  title: string;
  message: string;
  href: string;
  occurredAt: string;
};

export type AdminBellMessengerNotification = {
  id: string;
  kind: 'message';
  kindLabel: string;
  messageId: string;
  title: string;
  message: string;
  href: string;
  occurredAt: string;
};

export type AdminBellKanbanNotification = {
  id: string;
  kind: 'assigned' | 'moved' | 'commented' | 'due_changed' | 'priority';
  kindLabel: string;
  cardId: string;
  title: string;
  message: string;
  href: string;
  occurredAt: string;
};

export type AdminBellContractSigningNotification = {
  id: string;
  kind: 'signed' | 'rejected' | 'viewed';
  kindLabel: string;
  packageId: string;
  sessionId: string;
  title: string;
  message: string;
  href: string;
  occurredAt: string;
};

export type AdminBellPaymentLinkNotification = {
  id: string;
  kind: 'notified' | 'paid';
  kindLabel: string;
  paymentLinkId: string;
  packageId: string | null;
  title: string;
  message: string;
  href: string;
  occurredAt: string;
};

export type AdminBellContractConcludedNotification = {
  id: string;
  kind: 'REPAIR' | 'WINDOWS' | 'DOORS' | 'CEILINGS' | 'BLINDS' | 'FURNITURE';
  kindLabel: string;
  packageId: string;
  title: string;
  message: string;
  href: string;
  occurredAt: string;
};

export type AdminBellNotificationItem = {
  type: AdminBellNotificationType;
  id: string;
  date: string;
  link: string;
  text: string;
};

export function leadSourceToBellType(source: LeadSource): AdminBellNotificationType | null {
  switch (source) {
    case 'form_measurement':
    case 'form_callback':
    case 'form_director':
    case 'form_quote':
      return 'form';
    case 'quiz_mebel':
      return 'quizMebel';
    case 'quiz_remont':
      return 'quizRemont';
    case 'order':
      return 'order';
    case 'knowledge_feedback':
      return 'knowledgeFeedback';
    case 'site_feedback':
      return 'siteFeedback';
    default:
      return null;
  }
}

export function isLeadSourceNotifiable(
  source: LeadSource,
  settings: AdminNotificationsSettings | null,
  hasAccess: (resourceId: string) => boolean
): boolean {
  if (!settings) return true;
  switch (source) {
    case 'form_measurement':
      return settings.notifyOnMeasurementForm !== false;
    case 'form_callback':
      return settings.notifyOnCallbackForm !== false;
    case 'form_director':
      return hasAccess('admin.forms.director') && settings.notifyOnDirectorForm !== false;
    case 'form_quote':
      return settings.notifyOnQuoteForm !== false;
    case 'quiz_mebel':
      return hasAccess('admin.quiz.mebel') && settings.notifyOnQuizMebel !== false;
    case 'quiz_remont':
      return hasAccess('admin.quiz.remont') && settings.notifyOnQuizRemont !== false;
    case 'order':
      return settings.notifyOnOrders !== false;
    case 'knowledge_feedback':
      return settings.notifyOnKnowledgeFeedback !== false;
    case 'site_feedback':
      return settings.notifyOnSiteFeedback !== false;
    default:
      return false;
  }
}

export function filterNotifiableLeads(
  leads: UnifiedLeadItem[],
  settings: AdminNotificationsSettings | null,
  hasAccess: (resourceId: string) => boolean
): UnifiedLeadItem[] {
  return leads.filter((lead) => isLeadSourceNotifiable(lead.source, settings, hasAccess));
}

export function leadToBellNotificationItem(
  lead: UnifiedLeadItem
): AdminBellNotificationItem | null {
  const type = leadSourceToBellType(lead.source);
  if (!type) return null;

  let text = `${lead.sourceLabel} от ${lead.name}`;
  if (lead.source === 'order') {
    const orderNumber =
      typeof lead.payload.orderNumber === 'string' ? lead.payload.orderNumber : null;
    text = orderNumber
      ? `Новый заказ ${orderNumber} от ${lead.name}`
      : `${lead.sourceLabel} от ${lead.name}`;
  } else if (lead.source === 'site_feedback' || lead.source === 'knowledge_feedback') {
    const fbType = lead.payload.type as string | undefined;
    if (lead.source === 'site_feedback') {
      text =
        fbType === 'BUG'
          ? `Ошибка на сайте от ${lead.name}`
          : `Предложение по сайту от ${lead.name}`;
    } else {
      text =
        fbType === 'BUG'
          ? `Ошибка на платформе от ${lead.name}`
          : `Предложение по платформе от ${lead.name}`;
    }
  }

  const link =
    lead.detailUrl ??
    (lead.source === 'form_director'
      ? '/admin/director-messages'
      : lead.source.startsWith('form_') || lead.source.startsWith('quiz_')
        ? '/admin/leads'
        : '/admin/leads');

  return {
    type,
    id: lead.id,
    date: lead.createdAt,
    link,
    text,
  };
}

export function trainingToBellNotificationItem(
  item: AdminBellTrainingNotification
): AdminBellNotificationItem {
  const scoreSuffix =
    item.kind === 'quiz_passed' && item.scorePercent != null ? ` (${item.scorePercent}%)` : '';
  return {
    type: 'knowledgeTraining',
    id: item.id,
    date: item.occurredAt,
    link: `/admin/knowledge/materials/${item.materialId}`,
    text: `${item.kindLabel}${scoreSuffix}: ${item.userName} — «${item.materialTitle}»`,
  };
}

export function workDayToBellNotificationItem(
  item: AdminBellWorkDayNotification
): AdminBellNotificationItem {
  const workDateLabel = new Date(item.workDate).toLocaleDateString('ru-RU');
  const dateLabel =
    item.requestDateTo && item.requestDateTo !== item.workDate
      ? `${workDateLabel}–${new Date(item.requestDateTo).toLocaleDateString('ru-RU')}`
      : workDateLabel;
  let suffix = '';
  if (item.kind === 'late' && item.lateMinutes > 0) {
    suffix = ` (+${item.lateMinutes} мин)`;
  } else if (item.kind === 'early_leave' && item.earlyLeaveMinutes > 0) {
    suffix = ` (−${item.earlyLeaveMinutes} мин)`;
  }
  const isRequest =
    item.kind === 'day_off_request' ||
    item.kind === 'early_leave_request' ||
    item.kind === 'late_arrival_request' ||
    item.kind === 'sick_leave_request' ||
    item.kind === 'vacation_leave_request';
  const link = isRequest
    ? item.requestId
      ? `/admin/crm/work-day-requests?id=${item.requestId}`
      : '/admin/crm/work-day-requests'
    : `/admin/crm/work-days?userId=${item.userId}`;
  return {
    type: 'workDays',
    id: item.id,
    date: item.occurredAt,
    link,
    text: `${item.kindLabel}${suffix}: ${item.userName} — ${dateLabel}`,
  };
}

export function workDayNoShowToBellNotificationItem(
  item: AdminBellWorkDayNoShowNotification
): AdminBellNotificationItem {
  const workDateLabel = new Date(item.workDate).toLocaleDateString('ru-RU');
  return {
    type: 'workDayNoShow',
    id: item.id,
    date: item.occurredAt,
    link: `/admin/crm/work-days?userId=${item.userId}`,
    text: `Невыход на работу: ${item.userName} — ${workDateLabel} (начало в ${item.expectedStart})`,
  };
}

export function workDayRequestReviewToBellNotificationItem(
  item: AdminBellWorkDayRequestReviewNotification
): AdminBellNotificationItem {
  const workDateLabel = new Date(item.workDate).toLocaleDateString('ru-RU');
  const periodLabel =
    item.requestDateTo && item.requestDateTo !== item.workDate
      ? `${workDateLabel}–${new Date(item.requestDateTo).toLocaleDateString('ru-RU')}`
      : workDateLabel;
  const timePart =
    item.proposedEndTime != null &&
    (item.requestType === 'EARLY_LEAVE' || item.requestType === 'LATE_ARRIVAL')
      ? ` ${item.requestType === 'LATE_ARRIVAL' ? 'к' : 'до'} ${item.proposedEndTime}`
      : '';
  const decision = item.status === 'approved' ? 'согласован' : 'отклонён';
  const commentSuffix = item.reviewComment ? `. ${item.reviewComment}` : '';
  return {
    type: 'myWorkDayRequests',
    id: item.id,
    date: item.reviewedAt,
    link: '/admin/crm/my-work-day',
    text: `Запрос «${item.requestTypeLabel}»${timePart} ${decision} — ${periodLabel}${commentSuffix}`,
  };
}

export function waybillToBellNotificationItem(
  item: AdminBellWaybillNotification
): AdminBellNotificationItem {
  return {
    type: 'waybills',
    id: item.id,
    date: item.occurredAt,
    link: item.href || '/admin/crm/waybills',
    text: item.message ? `${item.title}: ${item.message}` : item.title,
  };
}

export function installationScheduleToBellNotificationItem(
  item: AdminBellInstallationScheduleNotification
): AdminBellNotificationItem {
  return {
    type: 'installationSchedules',
    id: item.id,
    date: item.occurredAt,
    link: item.href || '/admin/crm/installation-schedules',
    text: item.message ? `${item.title}: ${item.message}` : item.title,
  };
}

export function repairScheduleToBellNotificationItem(
  item: AdminBellRepairScheduleNotification
): AdminBellNotificationItem {
  return {
    type: 'repairSchedules',
    id: item.id,
    date: item.occurredAt,
    link: item.href || '/admin/crm/repair-schedules',
    text: item.message ? `${item.title}: ${item.message}` : item.title,
  };
}

export function furnitureScheduleToBellNotificationItem(
  item: AdminBellFurnitureScheduleNotification
): AdminBellNotificationItem {
  return {
    type: 'furnitureSchedules',
    id: item.id,
    date: item.occurredAt,
    link: item.href || '/admin/crm/furniture-schedules',
    text: item.message ? `${item.title}: ${item.message}` : item.title,
  };
}

export function measurementToBellNotificationItem(
  item: AdminBellMeasurementNotification
): AdminBellNotificationItem {
  return {
    type: 'measurements',
    id: item.id,
    date: item.occurredAt,
    link: item.href || `/admin/crm/measurements/${item.measurementId}`,
    text: item.message ? `${item.title}: ${item.message}` : item.title,
  };
}

export function incassationToBellNotificationItem(
  item: AdminBellIncassationNotification
): AdminBellNotificationItem {
  return {
    type: 'incassations',
    id: item.id,
    date: item.occurredAt,
    link: item.href || '/admin/dp',
    text: item.message ? `${item.title}: ${item.message}` : item.title,
  };
}

export function salesTotalsToBellNotificationItem(
  item: AdminBellSalesTotalsNotification
): AdminBellNotificationItem {
  return {
    type: 'salesTotals',
    id: item.id,
    date: item.occurredAt,
    link: item.href || '/admin/dp',
    text: item.message ? `${item.title}: ${item.message}` : item.title,
  };
}

export function installerAdvanceSheetToBellNotificationItem(
  item: AdminBellInstallerAdvanceSheetNotification
): AdminBellNotificationItem {
  return {
    type: 'installerAdvanceSheets',
    id: item.id,
    date: item.occurredAt,
    link: item.href || '/admin/installer-advance-sheets',
    text: item.message ? `${item.title}: ${item.message}` : item.title,
  };
}

export function calendarToBellNotificationItem(
  item: AdminBellCalendarNotification
): AdminBellNotificationItem {
  return {
    type: 'calendar',
    id: item.id,
    date: item.occurredAt,
    link: item.href || '/admin/calendar',
    text: item.message ? `${item.title}: ${item.message}` : item.title,
  };
}

export function meetingsToBellNotificationItem(
  item: AdminBellMeetingsNotification
): AdminBellNotificationItem {
  return {
    type: 'meetings',
    id: item.id,
    date: item.occurredAt,
    link: item.href || '/admin/meetings',
    text: item.message ? `${item.kindLabel}: ${item.message}` : item.kindLabel,
  };
}

export function messengerToBellNotificationItem(
  item: AdminBellMessengerNotification
): AdminBellNotificationItem {
  return {
    type: 'messenger',
    id: item.id,
    date: item.occurredAt,
    link: item.href || '/admin/messenger',
    text: item.message ? `${item.title}: ${item.message}` : item.title,
  };
}

export function kanbanToBellNotificationItem(
  item: AdminBellKanbanNotification
): AdminBellNotificationItem {
  return {
    type: 'kanban',
    id: item.id,
    date: item.occurredAt,
    link: item.href || '/admin/kanban',
    text: item.message ? `${item.title}: ${item.message}` : item.title,
  };
}

export function remoteHelpToBellNotificationItem(
  item: AdminBellRemoteHelpNotification
): AdminBellNotificationItem {
  return {
    type: 'remoteHelp',
    id: item.id,
    date: item.occurredAt,
    link: item.href || '/admin',
    text: item.message ? `${item.title}: ${item.message}` : item.title,
  };
}

export function contractSigningToBellNotificationItem(
  item: AdminBellContractSigningNotification
): AdminBellNotificationItem {
  return {
    type: 'contractSigning',
    id: item.id,
    date: item.occurredAt,
    link: item.href || `/admin/contract-documents/contracts/${item.packageId}`,
    text: item.message ? `${item.title}: ${item.message}` : item.title,
  };
}

export function paymentLinkToBellNotificationItem(
  item: AdminBellPaymentLinkNotification
): AdminBellNotificationItem {
  return {
    type: 'paymentLink',
    id: item.id,
    date: item.occurredAt,
    link: item.href || '/admin/accounting/invoices',
    text: item.message ? `${item.title}: ${item.message}` : item.title,
  };
}

export function contractConcludedToBellNotificationItem(
  item: AdminBellContractConcludedNotification
): AdminBellNotificationItem {
  return {
    type: 'contractConcluded',
    id: item.id,
    date: item.occurredAt,
    link: item.href || `/admin/contract-documents/contracts/${item.packageId}`,
    text: item.message ? `${item.title}: ${item.message}` : item.title,
  };
}

export function reviewToBellNotificationItem(review: AdminReview): AdminBellNotificationItem {
  return {
    type: 'review',
    id: review.id,
    date: review.createdAt,
    link: `/admin/catalog/products/${review.productId}/edit`,
    text: `Новый отзыв на «${review.product?.name || 'Товар'}» от ${review.userName}`,
  };
}

export function supportToBellNotificationItem(
  conversation: AdminSupportConversation
): AdminBellNotificationItem {
  const userName =
    conversation.user?.firstName || conversation.user?.lastName
      ? `${conversation.user.firstName || ''} ${conversation.user.lastName || ''}`.trim()
      : conversation.user?.email || 'клиента';

  return {
    type: 'support',
    id: conversation.id,
    date: conversation.updatedAt,
    link: '/admin/support',
    text: `Сообщение в чате от ${userName}`,
  };
}

export function parseLeadSourceFromBellId(id: string): LeadSource | null {
  const colonIdx = id.indexOf(':');
  if (colonIdx <= 0) return null;
  const prefix = id.slice(0, colonIdx);
  return (LEAD_SOURCES as readonly string[]).includes(prefix) ? (prefix as LeadSource) : null;
}

export function isNotificationItemEnabled(
  item: AdminBellNotificationItem,
  settings: AdminNotificationsSettings | null,
  hasAccess: (resourceId: string) => boolean,
  userRole?: string | null
): boolean {
  const leadSource = parseLeadSourceFromBellId(item.id);
  if (leadSource) {
    if (
      (leadSource === 'knowledge_feedback' || leadSource === 'site_feedback') &&
      userRole !== 'SUPER_ADMIN'
    ) {
      return false;
    }
    return isLeadSourceNotifiable(leadSource, settings, hasAccess);
  }

  if (item.type === 'knowledgeTraining') {
    return hasAccess('admin.knowledge') && isBellTypeEnabled(item.type, settings);
  }

  if (item.type === 'workDays') {
    return hasAccess('admin.crm.work-days') && isBellTypeEnabled(item.type, settings);
  }

  // Невыходы сотрудников — только руководству: суперадмину и админу.
  if (item.type === 'workDayNoShow') {
    return (
      canReceiveWorkDayNoShow(userRole) &&
      hasAccess('admin.crm.work-days') &&
      isBellTypeEnabled(item.type, settings)
    );
  }

  if (item.type === 'myWorkDayRequests') {
    // Адресные уведомления об ответах на собственные запросы — без требования доступа к журналу.
    return isBellTypeEnabled(item.type, settings);
  }

  if (item.type === 'waybills') {
    return (
      (hasAccess('admin.crm.waybills') || hasAccess('admin.crm.waybills.my')) &&
      isBellTypeEnabled(item.type, settings)
    );
  }

  if (item.type === 'installationSchedules') {
    return (
      (hasAccess('admin.crm.installation-schedules') ||
        hasAccess('admin.crm.installation-schedules.my')) &&
      isBellTypeEnabled(item.type, settings)
    );
  }

  if (item.type === 'repairSchedules') {
    return hasAccess('admin.crm.repair-schedules') && isBellTypeEnabled(item.type, settings);
  }

  if (item.type === 'furnitureSchedules') {
    return hasAccess('admin.crm.furniture-schedules') && isBellTypeEnabled(item.type, settings);
  }

  if (item.type === 'measurements') {
    return (
      (hasAccess('admin.crm.measurements') || hasAccess('admin.crm.measurements.my')) &&
      isBellTypeEnabled(item.type, settings)
    );
  }

  if (item.type === 'contractSigning') {
    return (
      (hasAccess('admin.contract-documents') || hasAccess('admin.contract-documents.contracts')) &&
      isBellTypeEnabled(item.type, settings)
    );
  }

  if (item.type === 'paymentLink') {
    return hasAccess('admin.accounting.invoices') && isBellTypeEnabled(item.type, settings);
  }

  if (item.type === 'contractConcluded') {
    return (
      (hasAccess('admin.contract-documents') || hasAccess('admin.contract-documents.contracts')) &&
      isBellTypeEnabled(item.type, settings)
    );
  }

  if (item.type === 'incassations') {
    // Адресные уведомления менеджеру кассы и сдающему — без требования доступа к журналу.
    return isBellTypeEnabled(item.type, settings);
  }

  if (item.type === 'salesTotals') {
    // Рассылка всем с включённым чекбоксом — без требования доступа к журналу ДП.
    return isBellTypeEnabled(item.type, settings);
  }

  if (item.type === 'installerAdvanceSheets') {
    // Рассылка всем с включённым чекбоксом — без требования доступа к разделу.
    return isBellTypeEnabled(item.type, settings);
  }

  if (item.type === 'calendar') {
    return hasAccess('admin.calendar') && isBellTypeEnabled(item.type, settings);
  }

  if (item.type === 'meetings') {
    return hasAccess('admin.meetings') && isBellTypeEnabled(item.type, settings);
  }

  if (item.type === 'messenger') {
    return hasAccess('admin.messenger') && isBellTypeEnabled(item.type, settings);
  }

  if (item.type === 'kanban') {
    return hasAccess('admin.kanban') && isBellTypeEnabled(item.type, settings);
  }

  return isBellTypeEnabled(item.type, settings);
}

export function isBellTypeEnabled(
  type: AdminBellNotificationType,
  settings: AdminNotificationsSettings | null
): boolean {
  if (!settings) return true;
  switch (type) {
    case 'review':
      return settings.notifyOnReviews !== false;
    case 'order':
      return settings.notifyOnOrders !== false;
    case 'support':
      return settings.notifyOnSupportChat !== false;
    case 'form':
      return (
        settings.notifyOnMeasurementForm !== false ||
        settings.notifyOnCallbackForm !== false ||
        settings.notifyOnDirectorForm !== false ||
        settings.notifyOnQuoteForm !== false
      );
    case 'quizMebel':
      return settings.notifyOnQuizMebel !== false;
    case 'quizRemont':
      return settings.notifyOnQuizRemont !== false;
    case 'knowledgeFeedback':
      return settings.notifyOnKnowledgeFeedback !== false;
    case 'siteFeedback':
      return settings.notifyOnSiteFeedback !== false;
    case 'knowledgeTraining':
      return settings.notifyOnKnowledgeTraining !== false;
    case 'workDays':
      return settings.notifyOnWorkDays !== false;
    case 'workDayNoShow':
      return settings.notifyOnWorkDayNoShow !== false;
    case 'myWorkDayRequests':
      return settings.notifyOnWorkDayRequestReviews !== false;
    case 'waybills':
      return settings.notifyOnWaybills !== false;
    case 'installationSchedules':
      return settings.notifyOnInstallationSchedules !== false;
    case 'repairSchedules':
      return settings.notifyOnRepairSchedules !== false;
    case 'furnitureSchedules':
      return settings.notifyOnFurnitureSchedules !== false;
    case 'measurements':
      // Фид уже отфильтрован по kind на бэкенде; проверяем, что включён хоть один из двух флагов.
      return (
        settings.notifyOnMeasurements !== false || settings.notifyOnMeasurementCreated !== false
      );
    case 'contractSigning':
      return settings.notifyOnContractSigning !== false;
    case 'paymentLink':
      return settings.notifyOnPaymentLinks !== false;
    case 'contractConcluded':
      // Фид уже отфильтрован по kind на бэкенде; показываем, если включено хоть одно направление.
      return (
        settings.notifyOnContractConcludedRepair !== false ||
        settings.notifyOnContractConcludedWindows !== false ||
        settings.notifyOnContractConcludedDoors !== false ||
        settings.notifyOnContractConcludedCeilings !== false ||
        settings.notifyOnContractConcludedBlinds !== false ||
        settings.notifyOnContractConcludedFurniture !== false
      );
    case 'incassations':
      return settings.notifyOnIncassations !== false;
    case 'installerAdvanceSheets':
      return settings.notifyOnInstallerAdvanceSheets !== false;
    case 'salesTotals':
      return settings.notifyOnSalesTotals !== false;
    case 'calendar':
      return true;
    case 'meetings':
      return true;
    case 'messenger':
      return true;
    case 'kanban':
      return true;
    case 'remoteHelp':
      // Адресные события сеансов помощи — всегда включены (стиль мессенджера/канбана).
      return true;
    default:
      return false;
  }
}

export function buildDesktopNotification(item: AdminBellNotificationItem): {
  title: string;
  body: string;
  tag: string;
} {
  const tag = `${item.type}-${item.id}`;
  switch (item.type) {
    case 'review':
      return { title: 'Новый отзыв', body: item.text.replace(/^Новый отзыв на /, ''), tag };
    case 'order':
      return { title: 'Новый заказ', body: item.text.replace(/^Новый заказ /, ''), tag };
    case 'support':
      return {
        title: 'Сообщение в чате',
        body: item.text.replace(/^Сообщение в чате от /, ''),
        tag,
      };
    case 'form':
      return { title: 'Новая заявка', body: item.text, tag };
    case 'quizMebel':
      return {
        title: 'Квиз — Мебель на заказ',
        body: item.text.replace(/^Квиз — Мебель[^ ]* /, ''),
        tag,
      };
    case 'quizRemont':
      return {
        title: 'Квиз — Ремонт и отделка',
        body: item.text.replace(/^Квиз — Ремонт[^ ]* /, ''),
        tag,
      };
    case 'knowledgeFeedback':
      return {
        title: item.text.startsWith('Ошибка')
          ? 'Ошибка на обучающей платформе'
          : 'Предложение по обучающей платформе',
        body: item.text.replace(/^(Ошибка на платформе|Предложение по платформе) от /, ''),
        tag,
      };
    case 'siteFeedback':
      return {
        title: item.text.startsWith('Ошибка') ? 'Ошибка на сайте' : 'Предложение по сайту',
        body: item.text.replace(/^(Ошибка на сайте|Предложение по сайту) от /, ''),
        tag,
      };
    case 'knowledgeTraining': {
      // Совпадает с tag Web Push (knowledge-training-notify.service), чтобы OS схлопывала дубли.
      const [kind, materialId, userId] = item.id.split(':');
      const pushAlignedTag =
        kind && materialId && userId ? `knowledge-training-${kind}-${materialId}-${userId}` : tag;
      return {
        title: 'Динамика обучения',
        body: item.text,
        tag: pushAlignedTag,
      };
    }
    case 'workDays':
      return {
        title: 'Учёт рабочего времени',
        body: item.text,
        tag,
      };
    case 'workDayNoShow':
      return {
        title: 'Невыход на работу',
        body: item.text,
        tag,
      };
    case 'myWorkDayRequests':
      return {
        title: 'Ответ на запрос рабочего времени',
        body: item.text,
        tag,
      };
    case 'waybills':
      return {
        title: 'Путевой лист',
        body: item.text,
        tag,
      };
    case 'installationSchedules':
      return {
        title: 'График монтажей',
        body: item.text,
        tag,
      };
    case 'repairSchedules':
      return {
        title: 'График ремонтов',
        body: item.text,
        tag,
      };
    case 'furnitureSchedules':
      return {
        title: 'План-график мебели',
        body: item.text,
        tag,
      };
    case 'measurements':
      return {
        title: 'Замеры',
        body: item.text,
        tag,
      };
    case 'contractSigning':
      return {
        title: 'Подписание договоров',
        body: item.text,
        tag,
      };
    case 'paymentLink':
      return {
        title: 'Платёжные ссылки',
        body: item.text,
        tag,
      };
    case 'contractConcluded':
      return {
        title: 'Договор подписан',
        body: item.text,
        tag,
      };
    case 'incassations':
      return {
        title: 'Инкассация',
        body: item.text,
        tag,
      };
    case 'installerAdvanceSheets':
      return {
        title: 'Ведомость авансов',
        body: item.text,
        tag,
      };
    case 'salesTotals':
      return {
        title: 'Итоги продаж',
        body: item.text,
        tag,
      };
    case 'calendar':
      return {
        title: 'Календарь',
        body: item.text,
        tag,
      };
    case 'meetings':
      return {
        title: 'Онлайн-собрания',
        body: item.text,
        tag,
      };
    case 'messenger':
      return {
        title: 'Мессенджер',
        body: item.text,
        tag,
      };
    case 'kanban':
      return {
        title: 'Канбан',
        body: item.text,
        tag,
      };
    case 'remoteHelp':
      return {
        title: 'Удалённая помощь',
        body: item.text,
        tag,
      };
    default:
      return { title: 'Уведомление', body: item.text, tag };
  }
}

export function leadsToBellNotificationItems(
  leads: UnifiedLeadItem[]
): AdminBellNotificationItem[] {
  return leads
    .map(leadToBellNotificationItem)
    .filter((item): item is AdminBellNotificationItem => item !== null);
}
