import { getMoscowTodayIso } from '@/shared/lib/effective-periods';

/** С какого момента действуют сохраняемые настройки расчётов. */
export type ApplyFromMode = 'now' | 'date';

export type ApplyFromResolution =
  | { ok: true; applyFromDate?: string }
  | { ok: false; error: string };

/** Сегодня по Москве — минимальная дата поля «с даты». */
export function applyFromDateMinIso(now: Date = new Date()): string {
  return getMoscowTodayIso(now);
}

/**
 * Дата, с которой применить изменения («ГГГГ-ММ-ДД»): пусто или прошедшая — ошибка.
 * Задним числом настройки не меняются: договоры, подписанные раньше, считаются по прежним
 * значениям. Сегодняшняя дата — то же, что «с момента сохранения».
 */
export function resolveApplyFromDate(
  mode: ApplyFromMode,
  dateInput: string,
  now: Date = new Date()
): ApplyFromResolution {
  if (mode !== 'date') return { ok: true };
  const date = dateInput.trim();
  if (!date) {
    return {
      ok: false,
      error: 'Укажите дату, с которой применить изменения, или выберите «с момента сохранения».',
    };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { ok: false, error: 'Дата должна быть в формате ГГГГ-ММ-ДД.' };
  }
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    return { ok: false, error: 'Несуществующая дата.' };
  }
  if (date < applyFromDateMinIso(now)) {
    return {
      ok: false,
      error:
        'Прошедшую дату выбрать нельзя: настройки не меняются задним числом — договоры, подписанные раньше, считаются по прежним значениям.',
    };
  }
  return { ok: true, applyFromDate: date };
}

/** Момент применения для сообщения после сохранения: «с 20.12.2026» либо «с момента сохранения». */
export function describeApplyFrom(
  applyFromDate: string | undefined,
  formatFrom: (dateIso: string) => string
): string {
  if (!applyFromDate) return 'с момента сохранения';
  return formatFrom(applyFromDate);
}
