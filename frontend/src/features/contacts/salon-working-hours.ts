import type { TemporaryWorkingHoursInput, WorkingHoursInput } from '@/shared/lib/working-hours';

/**
 * Строки режима в форме админки. Пустая строка — «берётся общая»: у стандартного режима
 * салона — из подвала сайта, у временного — из стандартного режима салона.
 */
export type WorkingHoursForm = {
  weekdays: string;
  saturday: string;
  sunday: string;
};

/** Временный режим в форме: строки режима, повод и границы периода («ГГГГ-ММ-ДД» или пусто). */
export type TemporaryWorkingHoursFormRow = WorkingHoursForm & {
  /** Ключ строки списка — для React, в запрос не попадает */
  key: string;
  title: string;
  dateFrom: string;
  dateTo: string;
};

/** Строки формы → запрос API: пустые строки становятся null. */
export function toWorkingHoursInput(lines: WorkingHoursForm): WorkingHoursInput {
  return {
    weekdays: lines.weekdays.trim() || null,
    saturday: lines.saturday.trim() || null,
    sunday: lines.sunday.trim() || null,
  };
}

function hasContent(row: TemporaryWorkingHoursFormRow): boolean {
  return Boolean(
    row.title.trim() ||
    row.dateFrom ||
    row.dateTo ||
    row.weekdays.trim() ||
    row.saturday.trim() ||
    row.sunday.trim()
  );
}

/** Временные режимы формы → запрос API: без совсем пустых строк, пустые поля — null. */
export function toTemporaryWorkingHoursInput(
  rows: TemporaryWorkingHoursFormRow[]
): TemporaryWorkingHoursInput[] {
  return rows.filter(hasContent).map((row) => ({
    ...toWorkingHoursInput(row),
    title: row.title.trim() || null,
    dateFrom: row.dateFrom || null,
    dateTo: row.dateTo || null,
  }));
}

/**
 * Проверка периодов до отправки: текст ошибки или null. Начало периода должно быть
 * не позже окончания — та же проверка, что на бэкенде, только без лишнего запроса.
 */
export function validateTemporaryWorkingHours(rows: TemporaryWorkingHoursFormRow[]): string | null {
  const index = rows.findIndex((row) => row.dateFrom && row.dateTo && row.dateFrom > row.dateTo);
  return index === -1
    ? null
    : `Во временном режиме ${index + 1} дата начала периода позже даты окончания`;
}
