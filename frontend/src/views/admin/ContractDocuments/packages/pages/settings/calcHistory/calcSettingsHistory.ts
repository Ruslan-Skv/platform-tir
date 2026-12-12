import type { ContractCalcSettingsHistoryItem } from '@/shared/api/admin-contract-document-packages';

/** Одна строка истории значения настройки: с какого момента и что действовало. */
export type CalcSettingsHistoryRow = {
  id: string;
  status: ContractCalcSettingsHistoryItem['status'];
  /** «с 20.12.2026», «с начала учёта». */
  fromLabel: string;
  changedByName: string | null;
  createdAt: string | null;
  /** Значения периода текстом («наценка 40 %, налог 7 %»). */
  valueText: string;
};

export const CALC_SETTINGS_STATUS_LABEL: Record<CalcSettingsHistoryRow['status'], string> = {
  ACTIVE: 'действует',
  FUTURE: 'будущий',
  PAST: '',
};

/** Дата по Москве: «20.12.2026»; самая ранняя запись истории — «с начала учёта». */
export function formatCalcSettingsFromLabel(dateIso: string): string {
  if (dateIso.slice(0, 10) === '1970-01-01') return 'с начала учёта';
  const d = new Date(dateIso.length === 10 ? `${dateIso}T00:00:00.000Z` : dateIso);
  if (Number.isNaN(d.getTime())) return `с ${dateIso}`;
  return `с ${new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Europe/Moscow',
  }).format(d)}`;
}

/** «20.12.2026 14:05» — когда сохранили период; null — неизвестно. */
export function formatCalcSettingsChangedAt(createdAt: string | null): string | null {
  if (!createdAt) return null;
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Moscow',
  }).format(d);
}

/**
 * История одного значения по периодам направления (в истории — от новых к старым):
 * подряд идущие периоды с тем же значением схлопываются — остаются моменты, когда значение
 * менялось. Отдельные сохранения других настроек направления историю не засоряют.
 */
export function calcSettingsHistoryRows(
  history: ContractCalcSettingsHistoryItem[],
  valueOf: (item: ContractCalcSettingsHistoryItem) => string
): CalcSettingsHistoryRow[] {
  const kept: CalcSettingsHistoryRow[] = [];
  for (const item of [...history].reverse()) {
    const valueText = valueOf(item);
    if (kept.length > 0 && kept[kept.length - 1]!.valueText === valueText) continue;
    kept.push({
      id: item.id,
      status: item.status,
      fromLabel: formatCalcSettingsFromLabel(item.dateFrom),
      changedByName: item.changedByName,
      createdAt: item.createdAt,
      valueText,
    });
  }
  return kept.reverse();
}
