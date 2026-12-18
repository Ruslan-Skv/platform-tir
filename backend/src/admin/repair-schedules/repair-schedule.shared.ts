import { BadRequestException } from '@nestjs/common';
import {
  ContractDocumentPackageKind,
  ContractDocumentPackageStatus,
  Prisma,
  RepairScheduleEntryKind,
  RepairScheduleProjectStatus,
} from '@prisma/client';

import {
  explainPackageListPipelineStatus,
  packagePaidPercentFromExplain,
  type PackageListPipelineStatus,
} from '../contract-document-packages/list-pipeline/package-list-pipeline-status';
import { normalizeSearchText } from '../../common/utils/search-text.util';

/** Проекты «В работе» без записи за это число дней считаются «протухшими». */
export const REPAIR_SCHEDULE_STALE_DAYS = 7;

export const USER_SELECT = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  role: true,
} as const;

export const PROJECT_INCLUDE: Prisma.RepairScheduleProjectInclude = {
  installer: {
    select: { id: true, fullName: true, directions: true, grade: true, userId: true },
  },
  package: {
    select: {
      id: true,
      kind: true,
      title: true,
      status: true,
      formData: true,
      // Дата создания пакета — запасной момент, на который договор берёт настройки расчётов.
      createdAt: true,
      payments: {
        select: { amount: true, paymentType: true, addendumNumber: true, paymentDate: true },
      },
    },
  },
  createdBy: { select: USER_SELECT },
  updatedBy: { select: USER_SELECT },
  entries: {
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    take: 1,
    include: { createdBy: { select: USER_SELECT } },
  },
};

export const PROJECT_DETAIL_INCLUDE: Prisma.RepairScheduleProjectInclude = {
  ...PROJECT_INCLUDE,
  entries: {
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    include: { createdBy: { select: USER_SELECT } },
  },
};

/** Для списка корзины — как PROJECT_INCLUDE, плюс кто удалил. */
export const PROJECT_TRASH_INCLUDE: Prisma.RepairScheduleProjectInclude = {
  ...PROJECT_INCLUDE,
  deletedBy: { select: USER_SELECT },
};

/** Срок хранения договора в корзине до безвозвратного удаления. */
export const REPAIR_SCHEDULE_TRASH_RETENTION_DAYS = 30;
export const REPAIR_SCHEDULE_TRASH_RETENTION_MS =
  REPAIR_SCHEDULE_TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export function repairScheduleTrashPermanentDeleteAtIso(deletedAt: Date): string {
  return new Date(deletedAt.getTime() + REPAIR_SCHEDULE_TRASH_RETENTION_MS).toISOString();
}

export function emptyToNull(value?: string | null): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * Статус списка договоров → раздел план-графика:
 * «Подписан» → «Новые», «В работе» → «В работе», «Закрыт» → «Закрытые».
 * «В проекте» и «Отказ» проекта не касаются (null = не трогать).
 */
export function pipelineStatusToProjectStatus(
  pipeline: PackageListPipelineStatus | string,
): RepairScheduleProjectStatus | null {
  if (pipeline === 'SIGNED') return RepairScheduleProjectStatus.NEW;
  if (pipeline === 'WORK_IN_PROGRESS') return RepairScheduleProjectStatus.IN_PROGRESS;
  if (pipeline === 'CLOSED') return RepairScheduleProjectStatus.CLOSED;
  return null;
}

/** Порядок «жизненного цикла» проекта: статус двигается только вперёд. */
export const REPAIR_PROJECT_STATUS_RANK: Record<RepairScheduleProjectStatus, number> = {
  NEW: 0,
  IN_PROGRESS: 1,
  CLOSED: 2,
};

export function parseDateOnly(dateStr: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) throw new BadRequestException('date must be YYYY-MM-DD');
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

export function asFormDataRecord(formData: unknown): Record<string, unknown> {
  if (!formData || typeof formData !== 'object' || Array.isArray(formData)) return {};
  return formData as Record<string, unknown>;
}

export function customerFromFormData(formData: Record<string, unknown>) {
  const customer = asFormDataRecord(formData.customer);
  const object = asFormDataRecord(formData.object);
  const contract = asFormDataRecord(formData.contract);
  const str = (...values: unknown[]) => {
    for (const v of values) {
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    return null;
  };
  const phoneFromPhones = Array.isArray(customer.phones) ? customer.phones[0] : null;
  return {
    customerName: str(
      formData.customerName,
      formData.clientFullName,
      formData.fio,
      customer.fullName,
      customer.customerName,
      customer.fio,
    ),
    customerAddress: str(
      formData.customerAddress,
      formData.objectAddress,
      formData.address,
      object.objectAddress,
      customer.address,
      customer.customerAddress,
    ),
    customerPhone: str(
      formData.customerPhone,
      formData.clientPhone,
      formData.phone,
      customer.phone,
      phoneFromPhones,
      customer.customerPhone,
    ),
    contractNumber: str(formData.contractNumber, formData.dogovorNumber, contract.number),
  };
}

/**
 * Снимок полей проекта план-графика из formData пакета «Ремонт»: номер договора,
 * заказчик, суммы и срок. Пакет — источник истины; проект хранит копию,
 * которую нужно обновлять при изменении пакета.
 */
export function extractPackageProjectSnapshot(formData: unknown) {
  const form = asFormDataRecord(formData);
  const fromForm = customerFromFormData(form);
  const terms = extractPackageContractTerms(formData);
  return {
    contractNumber: fromForm.contractNumber,
    customerName: fromForm.customerName,
    customerAddress: fromForm.customerAddress,
    customerPhone: fromForm.customerPhone,
    contractSum:
      moneyFromFormContract(form, 'totalAmount') ?? moneyFromFormContract(form, 'contractCost'),
    payoutSum: moneyFromFormContract(form, 'prepaymentAmount'),
    workPeriodDays: terms.workPeriodDays ?? null,
    workStartActDate: terms.workStartActDate ? parseDateOnly(terms.workStartActDate) : null,
    workCloseActDate: terms.workCloseActDate ? parseDateOnly(terms.workCloseActDate) : null,
  };
}

export function decimalOrNull(value?: number | null): Prisma.Decimal | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return new Prisma.Decimal(value);
}

export function moneyFromUnknown(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'object' && value !== null && 'toNumber' in value) {
    const n = (value as { toNumber: () => number }).toNumber();
    return Number.isFinite(n) ? n : null;
  }
  const raw = String(value).replace(/\s/g, '').replace(',', '.');
  const match = raw.match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const n = Number(match[0]);
  return Number.isFinite(n) ? n : null;
}

export function moneyFromFormContract(
  formData: Record<string, unknown>,
  key: string,
): number | null {
  const contract = asFormDataRecord(formData.contract);
  return moneyFromUnknown(contract[key]);
}

export function normalizeContractKey(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase().replace(/\s+/g, '');
}

export function normalizeName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function matchInstallerId(
  name: string | null,
  installers: Array<{ id: string; fullName: string }>,
): string | null {
  if (!name) return null;
  const key = normalizeName(name);
  const exact = installers.find((i) => normalizeName(i.fullName) === key);
  if (exact) return exact.id;
  const partial = installers.find(
    (i) => normalizeName(i.fullName).includes(key) || key.includes(normalizeName(i.fullName)),
  );
  return partial?.id ?? null;
}

/**
 * Поиск списка план-графика: номер договора, заказчик, адрес, мастер, объём работ.
 * Номер берётся тот, что показан в списке (после `withDerived` — живой из пакета,
 * а не сохранённый снимок); регистр и раскладка двойников («р»/«p») не важны.
 * Пустой запрос ничего не отсекает.
 */
export function filterRepairProjectsBySearch<
  T extends {
    contractNumber: string | null;
    customerName: string | null;
    customerAddress: string | null;
    installerName: string | null;
    workScope: string | null;
  },
>(rows: T[], search: string | null | undefined): T[] {
  const needle = normalizeSearchText(search);
  if (!needle) return rows;
  return rows.filter((row) =>
    [
      row.contractNumber,
      row.customerName,
      row.customerAddress,
      row.installerName,
      row.workScope,
    ].some((value) => normalizeSearchText(value).includes(needle)),
  );
}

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

export type RepairContractMeta = {
  /** Дата подписания договора (из пакета: момент заключения либо дата блока «Договор»). */
  contractDate: string | null;
  workPeriodDays: number | null;
  workStartActDate: string | null;
  workCloseActDate: string | null;
  calculatedEndDateBase: string | null;
  calculatedEndDate: string | null;
  effectiveWorkPeriodDays: number | null;
  syncedFromPackage: boolean;
  addendums: RepairContractAddendumMeta[];
  contractTimelineEvents: RepairContractTimelineEvent[];
};

function parseIsoDateOnly(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const t = value.trim();
  if (!t) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** Гибкий разбор даты: ISO (YYYY-MM-DD…) или DD.MM.YYYY (поле «Дата» в блоке договора). */
function parseFlexibleDateOnly(value: unknown): string | null {
  const iso = parseIsoDateOnly(value);
  if (iso) return iso;
  if (typeof value !== 'string') return null;
  const m = /^(\d{2})\.(\d{2})\.(\d{4})/.exec(value.trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

function dateToIso(value: Date | null | undefined): string | null {
  if (!value) return null;
  const y = value.getUTCFullYear();
  const m = String(value.getUTCMonth() + 1).padStart(2, '0');
  const d = String(value.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseWorkPeriodDays(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const n = Math.trunc(raw);
    return n >= 1 && n <= 3650 ? n : null;
  }
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!/^\d+$/.test(s)) return null;
  const n = parseInt(s, 10);
  return Number.isFinite(n) && n >= 1 && n <= 3650 ? n : null;
}

function parseSignedDays(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const n = Math.trunc(raw);
    return n === 0 ? null : n;
  }
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!/^-?\d+$/.test(s)) return null;
  const n = parseInt(s, 10);
  if (!Number.isFinite(n) || n === 0) return null;
  return n;
}

/** Добавляет N рабочих дней (пн–пт); день начала — первый рабочий день отсчёта. */
export function addWorkingDaysExcludingWeekends(
  startIso: string,
  workingDays: number,
): string | null {
  const count = Math.trunc(workingDays);
  if (count < 1) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startIso.trim());
  if (!m) return null;
  const cursor = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  let counted = 0;
  for (let guard = 0; guard < 10_000 && counted < count; guard++) {
    const dow = cursor.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      counted++;
      if (counted === count) return dateToIso(cursor);
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return null;
}

function formatRuDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
}

function addendumStatusLabel(status: string): string {
  if (status === 'SIGNED') return 'подписано';
  if (status === 'PAID') return 'оплачено';
  if (status === 'OPEN') return 'открыто';
  return status;
}

function changeDaysLabel(days: number): string {
  const abs = Math.abs(days);
  const unit = workPeriodUnit(abs);
  if (days > 0) return `увеличение срока на ${days} раб. ${unit}`;
  return `уменьшение срока на ${abs} раб. ${unit}`;
}

function workPeriodUnit(days: number): string {
  const n = Math.abs(days) % 100;
  const n1 = n % 10;
  if (n > 10 && n < 20) return 'дней';
  if (n1 === 1) return 'день';
  if (n1 >= 2 && n1 <= 4) return 'дня';
  return 'дней';
}

export function extractPackageContractTerms(formData: unknown): {
  workPeriodDays: number | null;
  workStartActDate: string | null;
  workCloseActDate: string | null;
  addendums: RepairContractAddendumMeta[];
} {
  const form = asFormDataRecord(formData);
  const contract = asFormDataRecord(form.contract);
  const workPeriodDays = parseWorkPeriodDays(contract.workPeriod);
  const workStartActDate = parseIsoDateOnly(form.repairWorkStartActSignedAt);
  const workCloseActDate = parseIsoDateOnly(form.repairContractCloseActSignedAt);

  const slotCountRaw = form.addendumSlotCount;
  const slotCount =
    typeof slotCountRaw === 'number' && Number.isFinite(slotCountRaw)
      ? Math.max(0, Math.min(5, Math.trunc(slotCountRaw)))
      : 0;
  const slots = Array.isArray(form.addendumSlots) ? form.addendumSlots : [];
  const dates = Array.isArray(form.addendumDocumentDates) ? form.addendumDocumentDates : [];

  const addendums: RepairContractAddendumMeta[] = [];
  for (let i = 0; i < slotCount; i++) {
    const slot = asFormDataRecord(slots[i]);
    const status =
      typeof slot.status === 'string' && slot.status.trim() ? slot.status.trim() : 'OPEN';
    addendums.push({
      number: i + 1,
      documentDate: typeof dates[i] === 'string' && dates[i].trim() ? dates[i].trim() : null,
      status,
      workPeriodChangeDays: parseSignedDays(slot.workPeriodIncreaseDays),
      signedAt: parseIsoDateOnly(slot.signedAt),
      paidAt: parseIsoDateOnly(slot.paidAt),
    });
  }

  return { workPeriodDays, workStartActDate, workCloseActDate, addendums };
}

export function buildRepairContractMeta(input: {
  workPeriodDays: number | null | undefined;
  workStartActDate: Date | string | null | undefined;
  workCloseActDate: Date | string | null | undefined;
  packageFormData?: unknown;
  crmActWorkStartDate?: Date | null;
  crmActWorkEndDate?: Date | null;
  crmContractDurationDays?: number | null;
}): RepairContractMeta {
  const fromPkg = input.packageFormData ? extractPackageContractTerms(input.packageFormData) : null;
  const pkgForm = input.packageFormData ? asFormDataRecord(input.packageFormData) : null;
  const contractDate = pkgForm
    ? (parseIsoDateOnly(pkgForm.contractConcludedAt) ??
      parseFlexibleDateOnly(asFormDataRecord(pkgForm.contract).date))
    : null;

  const storedWorkPeriodDays =
    typeof input.workPeriodDays === 'number' ? input.workPeriodDays : null;
  const storedWorkStartActDate =
    typeof input.workStartActDate === 'string'
      ? parseIsoDateOnly(input.workStartActDate)
      : dateToIso(input.workStartActDate);
  const storedWorkCloseActDate =
    typeof input.workCloseActDate === 'string'
      ? parseIsoDateOnly(input.workCloseActDate)
      : dateToIso(input.workCloseActDate);

  /** Сохранённые на проекте поля имеют приоритет — правки в план-графике не затираются пакетом. */
  const workPeriodDays =
    storedWorkPeriodDays ??
    fromPkg?.workPeriodDays ??
    (typeof input.crmContractDurationDays === 'number' ? input.crmContractDurationDays : null);

  const workStartActDate =
    storedWorkStartActDate ??
    fromPkg?.workStartActDate ??
    dateToIso(input.crmActWorkStartDate ?? null);

  const workCloseActDate =
    storedWorkCloseActDate ??
    fromPkg?.workCloseActDate ??
    dateToIso(input.crmActWorkEndDate ?? null);

  const addendums = fromPkg?.addendums ?? [];
  const signedChangeDays = addendums
    .filter((a) => a.status === 'SIGNED' || a.status === 'PAID')
    .reduce((sum, a) => sum + (a.workPeriodChangeDays ?? 0), 0);

  const effectiveWorkPeriodDays =
    workPeriodDays != null ? Math.max(1, workPeriodDays + signedChangeDays) : null;

  const calculatedEndDateBase =
    workStartActDate && workPeriodDays != null
      ? addWorkingDaysExcludingWeekends(workStartActDate, workPeriodDays)
      : null;
  const calculatedEndDate =
    workStartActDate && effectiveWorkPeriodDays != null
      ? addWorkingDaysExcludingWeekends(workStartActDate, effectiveWorkPeriodDays)
      : null;

  const events: RepairContractTimelineEvent[] = [];

  if (workStartActDate) {
    const termHint =
      workPeriodDays != null
        ? ` — от этой даты считается срок договора (${workPeriodDays} раб. ${workPeriodUnit(workPeriodDays)})`
        : '';
    events.push({
      id: 'contract:work-start-act',
      date: workStartActDate,
      kind: 'CONTRACT',
      eventType: 'WORK_START_ACT',
      text: `Акт начала работ подписан${termHint}`,
    });
  }

  for (const addendum of addendums) {
    const eventDate =
      addendum.signedAt ??
      parseIsoDateOnly(addendum.documentDate) ??
      (addendum.documentDate && /^\d{2}\.\d{2}\.\d{4}$/.test(addendum.documentDate)
        ? (() => {
            const [d, m, y] = addendum.documentDate.split('.');
            return `${y}-${m}-${d}`;
          })()
        : null);
    if (!eventDate) continue;
    const change =
      addendum.workPeriodChangeDays != null
        ? `: ${changeDaysLabel(addendum.workPeriodChangeDays)}`
        : '';
    events.push({
      id: `contract:addendum-${addendum.number}`,
      date: eventDate,
      kind: 'CONTRACT',
      eventType: 'ADDENDUM',
      text: `Д/с №${addendum.number} (${addendumStatusLabel(addendum.status)})${change}`,
    });
  }

  if (calculatedEndDateBase && calculatedEndDateBase !== calculatedEndDate) {
    events.push({
      id: 'contract:calculated-end-base',
      date: calculatedEndDateBase,
      kind: 'CONTRACT',
      eventType: 'CALCULATED_END_BASE',
      text: `Расчётный срок окончания (без Д/с): ${formatRuDate(calculatedEndDateBase)}`,
    });
  }

  if (calculatedEndDate) {
    const withDs = signedChangeDays !== 0 ? ' с учётом Д/с' : workPeriodDays != null ? '' : '';
    events.push({
      id: 'contract:calculated-end',
      date: calculatedEndDate,
      kind: 'CONTRACT',
      eventType: 'CALCULATED_END',
      text: `Расчётный срок окончания договора${withDs}: ${formatRuDate(calculatedEndDate)}${
        effectiveWorkPeriodDays != null
          ? ` (${effectiveWorkPeriodDays} раб. ${workPeriodUnit(effectiveWorkPeriodDays)})`
          : ''
      }`,
    });
  }

  if (workCloseActDate) {
    events.push({
      id: 'contract:work-close-act',
      date: workCloseActDate,
      kind: 'CONTRACT',
      eventType: 'WORK_CLOSE_ACT',
      text: `Акт сдачи-приёмки подписан — фактическое окончание (${formatRuDate(workCloseActDate)})`,
    });
  }

  events.sort((a, b) => {
    if (a.date === b.date) return a.id < b.id ? 1 : -1;
    return a.date < b.date ? 1 : -1;
  });

  return {
    contractDate,
    workPeriodDays: workPeriodDays ?? null,
    workStartActDate,
    workCloseActDate,
    calculatedEndDateBase,
    calculatedEndDate,
    effectiveWorkPeriodDays,
    syncedFromPackage: Boolean(fromPkg),
    addendums,
    contractTimelineEvents: events,
  };
}

/** Пороги предупреждения о скором окончании срока договора (календарные дни). */
export const REPAIR_DEADLINE_WARN_DAYS = [20, 10, 3] as const;

export type RepairDeadlineWarningLevel = 'D20' | 'D10' | 'D3' | 'OVERDUE';

function todayUtcDateOnly(now = new Date()): Date {
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

/** Сколько календарных дней до даты (отрицательно = уже прошло). */
export function calendarDaysUntilIso(endIso: string, now = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(endIso.trim());
  if (!m) return null;
  const end = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const today = todayUtcDateOnly(now);
  return Math.round((end.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
}

export function buildDeadlineWarning(input: {
  calculatedEndDate: string | null;
  status: RepairScheduleProjectStatus;
  workCloseActDate: string | null;
  now?: Date;
}): {
  deadlineDaysLeft: number | null;
  deadlineWarning: RepairDeadlineWarningLevel | null;
} {
  if (input.status === RepairScheduleProjectStatus.CLOSED || input.workCloseActDate) {
    return { deadlineDaysLeft: null, deadlineWarning: null };
  }
  if (!input.calculatedEndDate) {
    return { deadlineDaysLeft: null, deadlineWarning: null };
  }
  const daysLeft = calendarDaysUntilIso(input.calculatedEndDate, input.now);
  if (daysLeft == null) {
    return { deadlineDaysLeft: null, deadlineWarning: null };
  }
  if (daysLeft < 0) {
    return { deadlineDaysLeft: daysLeft, deadlineWarning: 'OVERDUE' };
  }
  if (daysLeft <= 3) {
    return { deadlineDaysLeft: daysLeft, deadlineWarning: 'D3' };
  }
  if (daysLeft <= 10) {
    return { deadlineDaysLeft: daysLeft, deadlineWarning: 'D10' };
  }
  if (daysLeft <= 20) {
    return { deadlineDaysLeft: daysLeft, deadlineWarning: 'D20' };
  }
  return { deadlineDaysLeft: daysLeft, deadlineWarning: null };
}

/** Мастер, прикреплённый к договору в модалке «Заказ-наряды» пакета. */
export type RepairScheduleAttachedInstaller = {
  id: string;
  fullName: string;
  grade: string;
};

/** Сводка з/п мастеров по договору: полная начисленная и выданные авансы. */
export type { InstallerSalarySummary as RepairScheduleSalarySummary } from '../installer-settlements/installer-accrual';

/**
 * ID мастеров, прикреплённых к договору в модалке «Заказ-наряды»
 * (поле selectedRepairInstallerIds в formData пакета документов).
 */
export function extractAttachedInstallerIds(packageFormData: unknown): string[] {
  const form = asFormDataRecord(packageFormData);
  const raw = form.selectedRepairInstallerIds;
  if (!Array.isArray(raw)) return [];
  const ids: string[] = [];
  for (const value of raw) {
    if (typeof value === 'string' && value.trim()) ids.push(value.trim());
  }
  return ids;
}

export function withDerived<
  T extends {
    status: RepairScheduleProjectStatus;
    contractNumber?: string | null;
    workPeriodDays?: number | null;
    workStartActDate?: Date | null;
    workCloseActDate?: Date | null;
    package?: {
      kind?: ContractDocumentPackageKind | null;
      status?: ContractDocumentPackageStatus | string | null;
      formData?: unknown;
      payments?: Array<{
        amount: unknown;
        paymentType?: string | null;
        addendumNumber?: number | null;
        paymentDate?: Date | string | null;
      }>;
    } | null;
    entries: Array<{ date: Date; text: string; kind: RepairScheduleEntryKind; id: string }>;
  },
>(project: T) {
  const latestEntry = project.entries[0] ?? null;
  const stale =
    project.status === RepairScheduleProjectStatus.IN_PROGRESS &&
    (!latestEntry ||
      Date.now() - latestEntry.date.getTime() > REPAIR_SCHEDULE_STALE_DAYS * 24 * 60 * 60 * 1000);

  const pkg = project.package;
  // Один расчёт конвейера пакета даёт и % оплат, и «всё к оплате»
  // (сумма договора + все Д/с) для колонки «СД» списка план-графика.
  const pipelineExplain =
    pkg && pkg.kind
      ? explainPackageListPipelineStatus({
          kind: pkg.kind,
          status: pkg.status ?? null,
          formData: pkg.formData,
          payments: Array.isArray(pkg.payments)
            ? pkg.payments.map((p) => ({
                amount: String(p.amount ?? ''),
                paymentType: p.paymentType ?? null,
                addendumNumber: p.addendumNumber ?? null,
                paymentDate: p.paymentDate ?? null,
              }))
            : [],
        })
      : null;
  const paidPercent = pipelineExplain ? packagePaidPercentFromExplain(pipelineExplain) : null;

  const contractMeta = buildRepairContractMeta({
    workPeriodDays: project.workPeriodDays,
    workStartActDate: project.workStartActDate,
    workCloseActDate: project.workCloseActDate,
    packageFormData: project.package?.formData,
    crmActWorkStartDate: null,
    crmActWorkEndDate: null,
    crmContractDurationDays: null,
  });

  const deadline = buildDeadlineWarning({
    calculatedEndDate: contractMeta.calculatedEndDate,
    status: project.status,
    workCloseActDate: contractMeta.workCloseActDate,
  });

  return {
    ...project,
    latestEntry,
    stale,
    staleDays: REPAIR_SCHEDULE_STALE_DAYS,
    ...contractMeta,
    ...deadline,
    /** Живой номер договора из пакета: сохранённый на проекте снимок мог устареть. */
    contractNumber:
      (pkg ? customerFromFormData(asFormDataRecord(pkg.formData)).contractNumber : null) ??
      project.contractNumber ??
      null,
    /** Сколько процентов договора оплачено (журнал оплат пакета / всё к оплате); null — пакета нет. */
    paidPercent,
    /** Стоимость договора с доп. соглашениями («всё к оплате»); null — пакета нет / сумма неизвестна. */
    contractTotalRub: pipelineExplain?.payable.grandTotalRub ?? null,
    /** Сумма всех Д/с (отрицательная — уменьшение договора); null — пакета нет. */
    contractAddendumsTotalRub:
      pipelineExplain == null
        ? null
        : pipelineExplain.payable.addendumTotalsRub.reduce((sum, a) => sum + (a.totalRub ?? 0), 0),
    syncedFromPackage: Boolean(project.package),
    /** Эффективные поля для UI: live из пакета или сохранённые на проекте. */
    workPeriodDays: contractMeta.workPeriodDays,
    workStartActDate: contractMeta.workStartActDate,
    workCloseActDate: contractMeta.workCloseActDate,
  };
}
