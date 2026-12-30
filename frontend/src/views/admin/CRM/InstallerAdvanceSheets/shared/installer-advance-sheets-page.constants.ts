import type {
  InstallerAdvanceSheetItem,
  InstallerAdvanceSheetItemStatus,
  InstallerAdvanceSheetListStatus,
  InstallerAdvanceSheetStatus,
} from '@/shared/api/crm/admin-installer-advance-sheets';
import { REPAIR_STATUS_LABELS } from '@/views/admin/CRM/RepairSchedules/shared/repair-schedules';

/** Опции пагинации списка ведомостей — как в «Расчёте мастеров». */
export const IAS_PAGE_LIMIT_OPTIONS = [20, 50, 100, 200] as const;
export type IasPageLimit = (typeof IAS_PAGE_LIMIT_OPTIONS)[number];

/** Записей на странице по умолчанию. */
export const IAS_DEFAULT_PAGE_LIMIT: IasPageLimit = 50;

/** Фильтр списка по статусу ведомости; удалённые — в корзине, не в списке. */
export const IAS_STATUS_OPTIONS: {
  value: InstallerAdvanceSheetListStatus;
  label: string;
}[] = [
  { value: 'PENDING', label: 'Ожидают выплаты' },
  { value: 'QUESTION', label: 'Есть вопросы' },
  { value: 'PAID', label: 'Выплачены' },
];

/** Стадии пакета документов, которые говорят о договоре сами по себе: не подписан или отказ. */
const IAS_PACKAGE_STAGE_LABELS: Record<string, string> = {
  IN_PROGRESS: 'В проекте',
  REFUSED: 'Отказ',
};

/**
 * Подпись статуса договора под номером в карточке ведомости. Подписанный договор
 * «Ремонта» — статус план-графика ремонта (тот же, что на /admin/crm/repair-schedules);
 * стадия пакета «Договор заключён» не показывается — после подписания она не меняется
 * и ни о чём не говорит.
 */
export function formatIasContractStatus(
  item: Pick<InstallerAdvanceSheetItem, 'packageKind' | 'packageStatus' | 'repairStatus'>
): string | null {
  const stageLabel = IAS_PACKAGE_STAGE_LABELS[item.packageStatus ?? ''];
  if (stageLabel) return stageLabel;
  if (item.packageKind === 'REPAIR') {
    return item.repairStatus ? REPAIR_STATUS_LABELS[item.repairStatus] : 'Нет в план-графике';
  }
  return null;
}

/** Строки в удалённой ведомости не «ждут» выплаты — они отменены вместе с ней. */
export const IAS_DELETED_SHEET_ITEM_STATUS_LABEL = 'Отменено';

export type IasSheetStatusTone = 'pending' | 'partial' | 'question' | 'paid' | 'deleted';

/** Подпись и тон бейджа статуса ведомости (с учётом частичной выплаты) — для списка, карточки и модалки. */
export function getIasSheetStatusBadge(
  status: InstallerAdvanceSheetStatus,
  paidCount: number
): { label: string; tone: IasSheetStatusTone } {
  if (status === 'DELETED') return { label: 'Удалена', tone: 'deleted' };
  if (status === 'PAID') return { label: 'Выплачена', tone: 'paid' };
  if (status === 'QUESTION') return { label: 'Есть вопросы', tone: 'question' };
  if (paidCount > 0) return { label: 'Выдано частично', tone: 'partial' };
  return { label: 'Ожидает выплаты', tone: 'pending' };
}

export const IAS_ITEM_STATUS_LABELS: Record<InstallerAdvanceSheetItemStatus, string> = {
  PENDING: 'Ожидает выплаты',
  QUESTION: 'Есть вопрос',
  PAID: 'Выплачено',
};

/** Статус строки-удержания (отрицательная сумма): её не выдаём, а проводим. */
export const IAS_DEDUCTION_ITEM_STATUS_LABELS: Record<InstallerAdvanceSheetItemStatus, string> = {
  PENDING: 'Ожидает проведения',
  QUESTION: 'Есть вопрос',
  PAID: 'Удержано',
};

/** Отрицательная сумма строки — удержание (напр. мастер переполучил авансы по договору). */
export function isIasDeduction(amount: string | number | null | undefined): boolean {
  if (amount == null) return false;
  const value = Number(String(amount).replace(',', '.'));
  return Number.isFinite(value) && value < 0;
}

/** Роли, которым бэкенд разрешает создавать/редактировать ведомости. */
export const IAS_SHEET_AUTHOR_ROLES = [
  'SUPER_ADMIN',
  'BRIGADIER',
  'LEAD_SPECIALIST_FURNITURE',
  'LEAD_SPECIALIST_WINDOWS_DOORS',
] as const;

export function isIasSheetAuthor(role: string | undefined | null): boolean {
  return !!role && (IAS_SHEET_AUTHOR_ROLES as readonly string[]).includes(role);
}

export function formatIasDate(value: string | null | undefined) {
  if (!value) return '—';
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('ru-RU');
}

export function formatIasDateTime(value: string | null | undefined) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Сумма: копейки показываем только когда есть (авансы бывают с ними). */
export function formatIasMoney(value: string | number | null | undefined) {
  if (value == null) return '—';
  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: 'RUB',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number(value));
}

/** Разряд мастера («6» → «6р»). */
export function formatIasGradeShort(rawGrade: string | null | undefined): string {
  if (!rawGrade) return '';
  const match = rawGrade.match(/\d+/);
  const rank = match ? Number.parseInt(match[0] ?? '', 10) : NaN;
  if (!Number.isFinite(rank)) return rawGrade.trim() || '';
  return `${rank}р`;
}

/** Локальная дата в ISO (YYYY-MM-DD) без сдвига таймзоны. */
export function toLocalIsoDate(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** ФИО мастера кратко: «Иванов Иван» → «Иванов И.». */
export function formatIasShortName(fullName: string | null | undefined): string {
  const parts = (fullName ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '—';
  const [surname, name] = parts;
  return name ? `${surname} ${name[0]!.toUpperCase()}.` : surname;
}

export function todayIsoDate() {
  return toLocalIsoDate(new Date());
}

/** «5 ведомостей / 1 ведомость / 22 ведомости». */
export function formatIasCountLabel(total: number): string {
  const mod10 = total % 10;
  const mod100 = total % 100;
  let word = 'ведомостей';
  if (mod10 === 1 && mod100 !== 11) word = 'ведомость';
  else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) word = 'ведомости';
  return `${total} ${word}`;
}

/**
 * Сообщение об успешном создании ведомости: если бэкенд добавил строки в уже
 * созданную сегодня ведомость (автообъединение за день), говорим об этом явно,
 * а не «создана».
 */
export function formatIasCreatedMessage(sheet: {
  number: number;
  appendedToExisting?: boolean;
  mergedFrom?: number[];
}): string {
  const mergedFrom = sheet.mergedFrom ?? [];
  if (mergedFrom.length > 0) {
    const numbers = mergedFrom.map((number) => `№ ${number}`).join(', ');
    return `Строки добавлены в ведомость № ${sheet.number} (объединена с ${numbers})`;
  }
  if (sheet.appendedToExisting) {
    return `Строки добавлены в сегодняшнюю ведомость № ${sheet.number}`;
  }
  return `Ведомость № ${sheet.number} создана`;
}
