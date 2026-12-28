'use client';

import { apiFetch } from '@/shared/lib/api-fetch';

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

export type RepairScheduleProjectStatus = 'NEW' | 'IN_PROGRESS' | 'CLOSED';
export type RepairScheduleEntryKind = 'WEEKLY' | 'MILESTONE' | 'NOTE';

/** Строка журнала авансов мастера по договору (подсказка колонки «З/п»). */
export type RepairScheduleSalaryAdvanceRow = {
  id: string;
  /** Мастер записи; null — мастер удалён из справочника (аванс записан по имени). */
  installerId?: string | null;
  /** Дата выдачи (ISO). */
  paidAt: string;
  /** Сумма, ₽. */
  amount: number;
  installerName: string | null;
  /** CASH — наличные, BANK — банк; null — не указан. */
  paymentMethod: string | null;
  note: string | null;
  /** Кто выдал: ФИО либо email. */
  createdByName: string | null;
};

/** Мастер с переплатой по договору: выданные ему авансы превысили его начисление. */
export type RepairScheduleSalaryOverpaidMaster = {
  /** id мастера; null — мастер удалён из справочника (аванс записан по имени). */
  installerId: string | null;
  /** Имя мастера: живое из справочника либо снимок из записи. */
  installerName: string;
  /** На сколько выдано больше начисленного, ₽. */
  amount: number;
};

/** З/п мастеров по договору: полная начисленная (итог заказ-нарядов) и выданные авансы. */
export type RepairScheduleSalarySummary = {
  /** Полная з/п; null — мастера ещё не назначены на работы. */
  total: number | null;
  /** Выдано авансов, ₽. */
  paid: number;
  /** Выдано от полной з/п, % (округлён до целых); null — полная з/п неизвестна. */
  paidPercent: number | null;
  /** Журнал авансов договора (подсказка колонки «З/п»); пусто — выплат не было. */
  advances?: RepairScheduleSalaryAdvanceRow[];
  /**
   * Мастера, у которых выдача превысила начисление (по убыванию суммы);
   * отсутствует в старых ответах и когда переплаты по мастерам нет.
   */
  overpaidMasters?: RepairScheduleSalaryOverpaidMaster[];
};

export type RepairContractAddendumMeta = {
  number: number;
  documentDate: string | null;
  status: 'OPEN' | 'SIGNED' | 'PAID' | string;
  workPeriodChangeDays: number | null;
  signedAt: string | null;
  paidAt: string | null;
};

export type RepairContractTimelineEventType =
  | 'WORK_START_ACT'
  | 'ADDENDUM'
  | 'CALCULATED_END_BASE'
  | 'CALCULATED_END'
  | 'WORK_CLOSE_ACT';

export type RepairContractTimelineEvent = {
  id: string;
  date: string;
  kind: 'CONTRACT';
  eventType: RepairContractTimelineEventType;
  text: string;
};

export type RepairScheduleEntry = {
  id: string;
  projectId: string;
  date: string;
  kind: RepairScheduleEntryKind;
  text: string;
  createdAt: string;
  updatedAt: string;
  createdBy?: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
    role: string;
  } | null;
};

export type RepairScheduleProject = {
  id: string;
  status: RepairScheduleProjectStatus;
  contractNumber: string | null;
  workScope: string | null;
  installerId: string | null;
  installerName: string | null;
  packageId: string | null;
  customerName: string | null;
  customerAddress: string | null;
  customerPhone: string | null;
  contractSum: string | number | null;
  /** Сколько процентов договора оплачено (журнал оплат пакета / всё к оплате); null — пакета нет. */
  paidPercent?: number | null;
  /** Стоимость договора с доп. соглашениями («всё к оплате»); null — пакета нет / сумма неизвестна. */
  contractTotalRub?: number | null;
  /** Сумма всех Д/с (отрицательная — уменьшение договора); null — пакета нет. */
  contractAddendumsTotalRub?: number | null;
  payoutSum: string | number | null;
  furnitureInfo: string | null;
  workPeriodDays: number | null;
  workStartActDate: string | null;
  workCloseActDate: string | null;
  plannedStartDate: string | null;
  closedAt: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
  latestEntry: RepairScheduleEntry | null;
  stale: boolean;
  staleDays: number;
  calculatedEndDateBase?: string | null;
  calculatedEndDate?: string | null;
  effectiveWorkPeriodDays?: number | null;
  /** Дата подписания договора (из пакета); у проектов без пакета — нет. */
  contractDate?: string | null;
  syncedFromPackage?: boolean;
  /** Календарных дней до расчётного окончания; < 0 — просрочен. */
  deadlineDaysLeft?: number | null;
  /** Уровень предупреждения: ≤20 / ≤10 / ≤3 дн. или просрочка. */
  deadlineWarning?: 'D20' | 'D10' | 'D3' | 'OVERDUE' | null;
  addendums?: RepairContractAddendumMeta[];
  contractTimelineEvents?: RepairContractTimelineEvent[];
  entries?: RepairScheduleEntry[];
  installer?: {
    id: string;
    fullName: string;
    directions: string[];
    grade: string;
    userId: string | null;
  } | null;
  /** Мастера, прикреплённые к договору в модалке «Заказ-наряды» пакета. */
  attachedInstallers?: Array<{ id: string; fullName: string; grade: string }> | null;
  /** З/п мастеров по договору (итог заказ-нарядов + выданные авансы); есть только в списках планировщика. */
  salary?: RepairScheduleSalarySummary | null;
  package?: {
    id: string;
    kind?: string;
    title: string | null;
    status?: string;
    formData?: Record<string, unknown>;
  } | null;
};

export type RepairScheduleProjectInput = {
  status?: RepairScheduleProjectStatus;
  contractNumber?: string | null;
  workScope?: string | null;
  installerId?: string | null;
  installerName?: string | null;
  packageId?: string | null;
  customerName?: string | null;
  customerAddress?: string | null;
  customerPhone?: string | null;
  contractSum?: number | null;
  payoutSum?: number | null;
  furnitureInfo?: string | null;
  workPeriodDays?: number | null;
  workStartActDate?: string | null;
  workCloseActDate?: string | null;
  plannedStartDate?: string | null;
  note?: string | null;
};

export async function getRepairScheduleProjects(params?: {
  status?: RepairScheduleProjectStatus;
  installerId?: string;
  search?: string;
  staleOnly?: boolean;
}): Promise<RepairScheduleProject[]> {
  const search = new URLSearchParams();
  if (params?.status) search.set('status', params.status);
  if (params?.installerId) search.set('installerId', params.installerId);
  if (params?.search) search.set('search', params.search);
  if (params?.staleOnly) search.set('staleOnly', '1');
  const q = search.toString();
  const res = await apiFetch(`${API_URL}/admin/repair-schedules${q ? `?${q}` : ''}`, {
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) await throwApiError(res, 'Не удалось загрузить план-график ремонта');
  return res.json();
}

export async function getRepairScheduleProject(id: string): Promise<RepairScheduleProject> {
  const res = await apiFetch(`${API_URL}/admin/repair-schedules/${id}`, {
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) await throwApiError(res, 'Не удалось загрузить проект');
  return res.json();
}

export async function createRepairScheduleProject(
  data: RepairScheduleProjectInput
): Promise<RepairScheduleProject> {
  const res = await apiFetch(`${API_URL}/admin/repair-schedules`, {
    method: 'POST',
    headers: getAdminAuthHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) await throwApiError(res, 'Не удалось создать проект');
  return res.json();
}

export async function updateRepairScheduleProject(
  id: string,
  data: Partial<RepairScheduleProjectInput>
): Promise<RepairScheduleProject> {
  const res = await apiFetch(`${API_URL}/admin/repair-schedules/${id}`, {
    method: 'PATCH',
    headers: getAdminAuthHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) await throwApiError(res, 'Не удалось обновить проект');
  return res.json();
}

export async function setRepairScheduleProjectStatus(
  id: string,
  status: RepairScheduleProjectStatus
): Promise<RepairScheduleProject> {
  const res = await apiFetch(`${API_URL}/admin/repair-schedules/${id}/status`, {
    method: 'POST',
    headers: getAdminAuthHeaders(),
    body: JSON.stringify({ status }),
  });
  if (!res.ok) await throwApiError(res, 'Не удалось сменить статус');
  return res.json();
}

export async function deleteRepairScheduleProject(id: string): Promise<void> {
  const res = await apiFetch(`${API_URL}/admin/repair-schedules/${id}`, {
    method: 'DELETE',
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) await throwApiError(res, 'Не удалось переместить договор в корзину');
}

/** Строка корзины: проект + кто и когда удалил + дата безвозвратного удаления. */
export type RepairScheduleProjectTrashRow = RepairScheduleProject & {
  deletedAt: string;
  deletedById: string | null;
  deletedBy: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
    role: string;
  } | null;
  permanentDeleteAt: string | null;
};

export async function getRepairScheduleTrashCount(): Promise<number> {
  const res = await apiFetch(`${API_URL}/admin/repair-schedules/trash/count`, {
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) await throwApiError(res, 'Не удалось загрузить счётчик корзины');
  const data = (await res.json()) as { count: number };
  return data.count;
}

export async function getRepairScheduleTrash(params?: {
  search?: string;
  page?: number;
  limit?: number;
}): Promise<{
  data: RepairScheduleProjectTrashRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  trashRetentionDays?: number;
}> {
  const search = new URLSearchParams();
  if (params?.search?.trim()) search.set('search', params.search.trim());
  search.set('page', String(params?.page ?? 1));
  search.set('limit', String(Math.min(params?.limit ?? 20, 100)));
  const q = search.toString();
  const res = await apiFetch(`${API_URL}/admin/repair-schedules/trash${q ? `?${q}` : ''}`, {
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) await throwApiError(res, 'Не удалось загрузить корзину');
  return res.json();
}

export async function restoreRepairScheduleProject(id: string): Promise<RepairScheduleProject> {
  const res = await apiFetch(`${API_URL}/admin/repair-schedules/${id}/restore`, {
    method: 'POST',
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) await throwApiError(res, 'Не удалось восстановить договор');
  return res.json();
}

export async function addRepairScheduleEntry(
  projectId: string,
  data: { date: string; kind?: RepairScheduleEntryKind; text: string }
): Promise<RepairScheduleProject> {
  const res = await apiFetch(`${API_URL}/admin/repair-schedules/${projectId}/entries`, {
    method: 'POST',
    headers: getAdminAuthHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) await throwApiError(res, 'Не удалось добавить запись');
  return res.json();
}

export async function deleteRepairScheduleEntry(
  projectId: string,
  entryId: string
): Promise<RepairScheduleProject> {
  const res = await apiFetch(`${API_URL}/admin/repair-schedules/${projectId}/entries/${entryId}`, {
    method: 'DELETE',
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) await throwApiError(res, 'Не удалось удалить запись');
  return res.json();
}

export async function getMyRepairScheduleProjects(params?: {
  status?: RepairScheduleProjectStatus;
  search?: string;
}): Promise<RepairScheduleProject[]> {
  const search = new URLSearchParams();
  if (params?.status) search.set('status', params.status);
  if (params?.search) search.set('search', params.search);
  const q = search.toString();
  const res = await apiFetch(`${API_URL}/admin/repair-schedules/my${q ? `?${q}` : ''}`, {
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) await throwApiError(res, 'Не удалось загрузить мои ремонты');
  return res.json();
}

export type RepairScheduleAutoSyncResult = {
  scannedPackages: number;
  created: number;
  createdProjectIds: string[];
  statusUpdated: number;
};

/** Автозагрузка подписанных договоров «Ремонт» без проекта в план-график. */
export async function autoSyncRepairSchedules(): Promise<RepairScheduleAutoSyncResult> {
  const res = await apiFetch(`${API_URL}/admin/repair-schedules/auto-sync`, {
    method: 'POST',
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) await throwApiError(res, 'Не удалось синхронизировать договоры с план-графиком');
  return res.json();
}
