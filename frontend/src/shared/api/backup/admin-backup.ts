/**
 * Копия базы данных: скачивание SQL-дампа (pg_dump) на компьютер — кнопка в шапке админки, только суперадмин.
 * Формат тот же, что у scripts/backup.sh: файл восстанавливается scripts/restore-backup.sh.
 */
import { apiFetch } from '@/shared/lib/api-fetch';
import {
  ensureFreshAccessToken,
  getApiBaseUrl,
  getStoredAccessToken,
} from '@/shared/lib/auth-session';

/** Завершающая строка pg_dump (после неё идёт ещё \unrestrict). Нет строки — дамп оборван. */
const DUMP_COMPLETE_MARKER = /^-- PostgreSQL database dump complete\s*$/m;

/** Для поиска завершающей строки достаточно конца потока. */
const TAIL_LENGTH = 4096;

/** Дамп идёт минутами: таймаут запроса — с запасом к верхней границе дампа на сервере, а не 15 секунд. */
const DOWNLOAD_TIMEOUT_MS = 30 * 60_000;

export interface DownloadDatabaseBackupOptions {
  /** Сколько байт уже скачано; итоговый размер заранее неизвестен. */
  onProgress?: (receivedBytes: number) => void;
  signal?: AbortSignal;
}

export interface DownloadedDatabaseBackup {
  fileName: string;
  sizeBytes: number;
}

/** Скачивание отменил сам пользователь — это не ошибка. */
export class DatabaseBackupCancelledError extends Error {
  constructor() {
    super('Скачивание отменено');
    this.name = 'DatabaseBackupCancelledError';
  }
}

/** Имя файла из «attachment; filename="platform_tir_2026-12-21_15-30.sql"». */
export function parseBackupFileName(contentDisposition: string | null): string {
  const match = /filename="([^"]+)"/i.exec(contentDisposition ?? '');
  return match?.[1] ?? `database_${new Date().toISOString().slice(0, 10)}.sql`;
}

export function isCompleteDatabaseDump(tail: string): boolean {
  return DUMP_COMPLETE_MARKER.test(tail);
}

/** Конец потока как текст: завершающая строка — ASCII, поэтому байты читаются как есть. */
function asciiTail(bytes: Uint8Array): string {
  const slice =
    bytes.byteLength > TAIL_LENGTH ? bytes.subarray(bytes.byteLength - TAIL_LENGTH) : bytes;
  let text = '';
  for (const byte of slice) {
    text += String.fromCharCode(byte);
  }
  return text;
}

function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Большой blob браузер читает с диска уже после click() — отзывать URL сразу нельзя
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function errorMessage(payload: unknown, status: number): string {
  const message = (payload as { message?: string | string[] } | null)?.message;
  if (Array.isArray(message)) return message.join(', ');
  return typeof message === 'string' && message
    ? message
    : `Не удалось создать копию базы данных (${status})`;
}

export async function downloadDatabaseBackup(
  options: DownloadDatabaseBackupOptions = {}
): Promise<DownloadedDatabaseBackup> {
  await ensureFreshAccessToken(0);
  const token = getStoredAccessToken();
  if (!token) throw new Error('Нет авторизации');

  const { signal } = options;
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/backup/database`,
    { headers: { Authorization: `Bearer ${token}` }, signal },
    DOWNLOAD_TIMEOUT_MS
  );
  if (!res.ok) {
    throw new Error(errorMessage(await res.json().catch(() => null), res.status));
  }
  if (!res.body) throw new Error('Браузер не поддерживает скачивание потоком');

  const fileName = parseBackupFileName(res.headers.get('Content-Disposition'));
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let sizeBytes = 0;
  let tail = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done || value === undefined) break;
      chunks.push(value);
      sizeBytes += value.byteLength;
      tail = (tail + asciiTail(value)).slice(-TAIL_LENGTH);
      options.onProgress?.(sizeBytes);
    }
  } catch {
    if (signal?.aborted) throw new DatabaseBackupCancelledError();
    throw new Error(
      'Соединение оборвалось — копия не создана до конца. Повторите ещё раз; причина — в журнале backend.'
    );
  }
  if (signal?.aborted) throw new DatabaseBackupCancelledError();

  if (!isCompleteDatabaseDump(tail)) {
    throw new Error('Дамп оборван — файл не сохранён. Повторите ещё раз.');
  }

  // Блоки ответа лежат в обычных ArrayBuffer — тип у read() лишь шире (ArrayBufferLike)
  saveBlob(new Blob(chunks as Uint8Array<ArrayBuffer>[], { type: 'text/plain' }), fileName);
  return { fileName, sizeBytes };
}
