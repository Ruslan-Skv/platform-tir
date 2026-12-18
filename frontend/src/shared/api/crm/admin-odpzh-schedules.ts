'use client';

import { apiFetch } from '@/shared/lib/api-fetch';

import type { RepairScheduleSalarySummary } from './admin-repair-schedules';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

function getAdminAuthHeaders(): HeadersInit {
  if (typeof window === 'undefined') return { 'Content-Type': 'application/json' };
  const token = localStorage.getItem('admin_token') || localStorage.getItem('user_token');
  return token
    ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    : { 'Content-Type': 'application/json' };
}

async function throwApiError(res: Response, fallback: string): Promise<never> {
  const body = (await res.json().catch(() => ({}))) as { message?: string | string[] };
  throw new Error(Array.isArray(body.message) ? body.message.join(', ') : body.message || fallback);
}

export type OdpzhScheduleStatus = 'NEW' | 'IN_PROGRESS' | 'INSTALLATIONS_DONE' | 'CLOSED';

/** Направления план-графика ОДПЖ (мебель — отдельный раздел). */
export type OdpzhScheduleDirection = 'WINDOWS' | 'DOORS' | 'CEILINGS' | 'BLINDS';

/** Запись графика монтажей договора (для таймлайна). */
export type OdpzhScheduleEntry = {
  id: string;
  date: string;
  dateEnd: string | null;
  direction: string;
  status: 'PLANNED' | 'DONE' | 'FAILED';
  installerName: string | null;
  workOrderKey: string | null;
  completedAt: string | null;
};

/** Уровень предупреждения по сроку договора (≤20 / ≤10 / ≤3 дн. или просрочка). */
export type OdpzhDeadlineWarningLevel = 'D20' | 'D10' | 'D3' | 'OVERDUE';

/** Мастер, прикреплённый к договору в модалке «Заказ-наряды» (из справочника монтажников). */
export type OdpzhAttachedInstaller = {
  id: string;
  fullName: string;
  grade: string;
};

/** Распределение позиций заказ-наряда по мастерам: 'full' — все, 'partial' — часть, null — ничего. */
export type OdpzhWorkOrderDistribution = {
  status: 'full' | 'partial' | null;
  totalRows: number;
  assignedRows: number;
};

export type OdpzhScheduleRow = {
  id: string;
  contractNumber: string | null;
  kind: OdpzhScheduleDirection;
  status: OdpzhScheduleStatus;
  customerName: string | null;
  customerAddress: string | null;
  customerPhone: string | null;
  /** «Описание работ» из карточки договора. */
  objectDescription: string | null;
  /** «Примечание» менеджера из карточки договора. */
  managerNote: string | null;
  contractSum: number | null;
  /** Сколько процентов договора оплачено (журнал оплат / всё к оплате); null — суммы нет. */
  paidPercent: number | null;
  /** З/п мастеров по договору (итог заказ-нарядов + выданные авансы); null — мастера не назначены или скрыто ролью. */
  salary?: RepairScheduleSalarySummary | null;
  /** Дата договора (ISO). */
  contractDate: string | null;
  /** Срок договора в рабочих днях. */
  workPeriodDays: number | null;
  /** Контрольная дата окончания договора (ISO). */
  contractEndDate: string | null;
  /** Календарных дней до срока; < 0 — просрочен. */
  deadlineDaysLeft: number | null;
  deadlineWarning: OdpzhDeadlineWarningLevel | null;
  installerNames: string[];
  /**
   * Мастера, прикреплённые в модалке «Заказ-наряды» — выбор мастера для ведомости авансов.
   * Может отсутствовать в ответе бэкенда прежней версии (до его обновления).
   */
  attachedInstallers?: OdpzhAttachedInstaller[];
  /** Распределение позиций заказ-наряда по мастерам — подсветка иконки «Заказ-наряды»; может отсутствовать (см. выше). */
  workOrderDistribution?: OdpzhWorkOrderDistribution;
  nearestInstallationDate: string | null;
  lastInstallationDate: string | null;
  /** Сколько монтажей выполнено / всего. */
  installationsDoneCount: number;
  installationsTotalCount: number;
  /** Все монтажи графика выполнены (договор ещё не закрыт по конвейеру). */
  allInstallationsDone: boolean;
  /** Дата последнего выполненного монтажа (ISO). */
  lastCompletedInstallationDate: string | null;
  /** Дата закрытия договора — дата акта сдачи (ISO). */
  closedAt: string | null;
  entriesCount: number;
  entries: OdpzhScheduleEntry[];
  createdAt: string;
  updatedAt: string;
};

export async function getOdpzhSchedules(params?: {
  status?: OdpzhScheduleStatus;
  direction?: OdpzhScheduleDirection;
  search?: string;
}): Promise<OdpzhScheduleRow[]> {
  const search = new URLSearchParams();
  if (params?.status) search.set('status', params.status);
  if (params?.direction) search.set('direction', params.direction);
  if (params?.search) search.set('search', params.search);
  const q = search.toString();
  const res = await apiFetch(`${API_URL}/admin/odpzh-schedules${q ? `?${q}` : ''}`, {
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) await throwApiError(res, 'Не удалось загрузить план-график ОДПЖ');
  return res.json();
}
