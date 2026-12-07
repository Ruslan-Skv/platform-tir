/** Записей больше не храним: редактор и так лёгкий, а память — нет. */
export const HISTORY_MAX = 100;

/** История правок: записи состояний и курсор в них; redo — то, что правее курсора. */
export interface HistoryState<T> {
  entries: readonly T[];
  index: number;
}

export function createHistory<T>(initial: T): HistoryState<T> {
  return { entries: [initial], index: 0 };
}

/** Добавляет новое состояние, отбрасывая ветку redo; одинаковое состояние не дублируется. */
export function pushHistory<T>(
  history: HistoryState<T>,
  next: T,
  equals: (a: T, b: T) => boolean,
  max = HISTORY_MAX
): HistoryState<T> {
  if (equals(history.entries[history.index], next)) return history;
  const entries = [...history.entries.slice(0, history.index + 1), next];
  if (entries.length > max) entries.splice(0, entries.length - max);
  return { entries, index: entries.length - 1 };
}

/** Отменяет правку; возвращает то же состояние, если отменять нечего. */
export function undoHistory<T>(history: HistoryState<T>): HistoryState<T> {
  if (history.index <= 0) return history;
  return { entries: history.entries, index: history.index - 1 };
}

/** Возвращает отменённую правку; возвращает то же состояние, если возвращать нечего. */
export function redoHistory<T>(history: HistoryState<T>): HistoryState<T> {
  if (history.index >= history.entries.length - 1) return history;
  return { entries: history.entries, index: history.index + 1 };
}

/** Начинает историю заново — после сохранения или загрузки другого шаблона. */
export function resetHistory<T>(history: HistoryState<T>, initial: T): HistoryState<T> {
  if (equalsAt(history, initial)) return history;
  return createHistory(initial);
}

function equalsAt<T>(history: HistoryState<T>, value: T): boolean {
  return history.entries.length === 1 && history.index === 0 && history.entries[0] === value;
}

export function canUndo(history: HistoryState<unknown>): boolean {
  return history.index > 0;
}

export function canRedo(history: HistoryState<unknown>): boolean {
  return history.index < history.entries.length - 1;
}
