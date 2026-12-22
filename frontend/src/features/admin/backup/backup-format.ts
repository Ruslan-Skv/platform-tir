/** Размеры, длительности и даты в окне копии базы — по-русски, с пробелами-разрядами. */
const numberFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const dateTimeFormat = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const KILOBYTE = 1024;
const MEGABYTE = KILOBYTE * 1024;
const GIGABYTE = MEGABYTE * 1024;

export function formatBytes(bytes: number): string {
  if (bytes < MEGABYTE) return `${Math.max(1, Math.round(bytes / KILOBYTE))} КБ`;
  if (bytes < GIGABYTE) return `${numberFormat.format(bytes / MEGABYTE)} МБ`;
  return `${numberFormat.format(bytes / GIGABYTE)} ГБ`;
}

/** «45 с», «2 мин 10 с», «1 ч 5 мин». */
export function formatDuration(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600);
  if (hours > 0) return `${hours} ч ${minutes} мин`;
  if (minutes > 0) return `${minutes} мин ${seconds} с`;
  return `${seconds} с`;
}

/** «21.12.2026, 15:30» в часовом поясе пользователя; неизвестная дата — прочерк. */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '—' : dateTimeFormat.format(date);
}
