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

import {
  BackupDirectoryAccessError,
  type PickerDirectoryHandle,
  ensureDirectoryWritable,
  isDirectoryAccessError,
} from './backup-file-target';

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
  /**
   * Папка, выбранная пользователем: файл пишется в неё сразу, по мере получения данных.
   * Без неё — целиком копится в память и сохраняется браузером в папку загрузок.
   */
  target?: DatabaseBackupTarget | null;
}

export interface DatabaseBackupTarget {
  directory: PickerDirectoryHandle;
}

export interface DownloadedDatabaseBackup {
  fileName: string;
  sizeBytes: number;
  /** directory — в выбранную папку; downloads — браузер сам предложил куда сохранить. */
  savedTo: 'directory' | 'downloads';
  directoryName?: string;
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

/** Куда пишутся блоки дампа; оборванный дамп не должен оставлять недописанный файл. */
interface DumpSink {
  write(chunk: Uint8Array): Promise<void> | void;
  /** Дамп дочитан до конца — сохранить. */
  finish(): Promise<void>;
  /** Дамп оборван или отменён — ничего не оставлять. */
  abort(): Promise<void>;
}

function createDownloadsSink(fileName: string): DumpSink {
  const chunks: Uint8Array[] = [];
  return {
    write: (chunk) => {
      chunks.push(chunk);
    },
    finish: async () => {
      // Блоки ответа лежат в обычных ArrayBuffer — тип у read() лишь шире (ArrayBufferLike)
      saveBlob(new Blob(chunks as Uint8Array<ArrayBuffer>[], { type: 'text/plain' }), fileName);
    },
    abort: async () => {
      chunks.length = 0;
    },
  };
}

async function createDirectorySink(
  directory: PickerDirectoryHandle,
  fileName: string
): Promise<DumpSink> {
  const file = await directory.getFileHandle(fileName, { create: true });
  // createWritable пишет во временный файл и подставляет его под имя только в close():
  // недописанная копия под своим именем в папке не появится
  const writable = await file.createWritable();
  let aborted = false;
  return {
    write: async (chunk) => {
      await writable.write(chunk as Uint8Array<ArrayBuffer>);
    },
    finish: async () => {
      await writable.close();
    },
    abort: async () => {
      if (aborted) return;
      aborted = true;
      await writable.abort().catch(() => undefined);
    },
  };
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
  const { signal, target } = options;
  const res = await requestDatabaseDump(signal);
  if (!res.body) throw new Error('Браузер не поддерживает скачивание потоком');

  const fileName = parseBackupFileName(res.headers.get('Content-Disposition'));
  const reader = res.body.getReader();
  let sink: DumpSink;
  try {
    if (!target) {
      sink = createDownloadsSink(fileName);
    } else {
      if (!(await ensureDirectoryWritable(target.directory)))
        throw new BackupDirectoryAccessError();
      sink = await createDirectorySink(target.directory, fileName);
    }
  } catch (error) {
    // сервер остановит pg_dump, как только клиент отступит от ответа
    await Promise.resolve(reader.cancel?.()).catch(() => undefined);
    if (isDirectoryAccessError(error)) throw new BackupDirectoryAccessError();
    throw error;
  }

  const savedTo: DownloadedDatabaseBackup['savedTo'] = target ? 'directory' : 'downloads';

  const discard = () => sink.abort().catch(() => undefined);
  let sizeBytes = 0;
  let tail = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done || value === undefined) break;
      await sink.write(value);
      sizeBytes += value.byteLength;
      tail = (tail + asciiTail(value)).slice(-TAIL_LENGTH);
      options.onProgress?.(sizeBytes);
    }
  } catch (error) {
    await discard();
    if (signal?.aborted) throw new DatabaseBackupCancelledError();
    if (error instanceof DatabaseBackupCancelledError) throw error;
    throw new Error(
      'Соединение оборвалось — копия не создана до конца. Повторите ещё раз; причина — в журнале backend.'
    );
  }

  if (signal?.aborted) {
    await discard();
    throw new DatabaseBackupCancelledError();
  }
  if (!isCompleteDatabaseDump(tail)) {
    await discard();
    throw new Error('Дамп оборван — файл не сохранён. Повторите ещё раз.');
  }

  try {
    await sink.finish();
  } catch {
    await discard();
    throw new Error(
      'Файл копии не удалось записать на диск целиком. Освободите место и повторите.'
    );
  }
  return {
    fileName,
    sizeBytes,
    savedTo,
    directoryName: savedTo === 'directory' ? target?.directory.name : undefined,
  };
}

function requestDatabaseDump(signal?: AbortSignal): Promise<Response> {
  return withFreshToken(async (token) => {
    const res = await apiFetch(
      `${getApiBaseUrl()}/admin/backup/database`,
      { headers: { Authorization: `Bearer ${token}` }, signal },
      DOWNLOAD_TIMEOUT_MS
    );
    if (!res.ok) {
      throw new Error(errorMessage(await res.json().catch(() => null), res.status));
    }
    return res;
  });
}

/** Access-токен живёт в памяти — перед запросом восстанавливается из refresh-сессии. */
async function withFreshToken<T>(request: (token: string) => Promise<T>): Promise<T> {
  await ensureFreshAccessToken(0);
  const token = getStoredAccessToken();
  if (!token) throw new Error('Нет авторизации');
  return request(token);
}
