/**
 * Восстановление базы данных из файла дампа — только суперадмин; заменяет все данные сайта.
 * Файл уходит на сервер частями (лимит тела запроса в nginx — 25 МБ), сервер его проверяет,
 * и лишь по отдельному запросу заменяет базу, отчитываясь потоком событий (ndjson).
 */
import { apiFetch } from '@/shared/lib/api-fetch';
import { getApiBaseUrl } from '@/shared/lib/auth-session';

export type RestoreFileFormat = 'plain' | 'gzip' | 'custom';

export const RESTORE_FILE_FORMAT_LABEL: Record<RestoreFileFormat, string> = {
  plain: 'SQL-дамп',
  gzip: 'SQL-дамп в архиве gzip',
  custom: 'Архив pg_dump (custom)',
};

/** Часть загрузки — та же, что на сервере (RESTORE_CHUNK_SIZE). */
export const RESTORE_CHUNK_SIZE = 20 * 1024 * 1024;

/** Верхняя граница размера файла на сервере. */
export const MAX_RESTORE_FILE_BYTES = 4 * 1024 * 1024 * 1024;

/** Часть грузится и по медленному каналу; восстановление — до двух часов, как и на сервере. */
const CHUNK_TIMEOUT_MS = 10 * 60_000;
const RESTORE_TIMEOUT_MS = 2 * 60 * 60_000;

export interface RestoreUploadSession {
  uploadId: string;
  chunkSize: number;
  totalChunks: number;
}

export interface RestoreUploadInfo {
  uploadId: string;
  fileName: string;
  sizeBytes: number;
  format: RestoreFileFormat;
  /** Сколько таблиц создаёт дамп; для архива pg_dump неизвестно. */
  tables: number | null;
  /** Есть ли в дампе таблица миграций Prisma — признак копии базы приложения. */
  hasMigrationsTable: boolean | null;
}

export type RestoreStage = 'preparing' | 'restoring' | 'switching' | 'done' | 'failed';

export interface RestoreProgressEvent {
  stage: RestoreStage;
  message: string;
}

export interface RestoreMigrations {
  /** Миграции кода, которых нет в восстановленной базе, — копия старше приложения. */
  missingInDatabase: string[];
  /** Миграции в копии, которых нет в коде, — копия новее приложения. */
  unknownToApp: string[];
}

export interface RestoreResult extends RestoreProgressEvent {
  fileName: string;
  format: RestoreFileFormat;
  durationMs: number;
  migrations: RestoreMigrations | null;
}

export interface RestoreFailureEvent extends RestoreProgressEvent {
  /** Техническая причина — для подробностей. */
  detail: string;
  /** Рабочая база уже заменена (сбой после удаления старой). */
  databaseReplaced: boolean;
}

/** Текущее или последнее восстановление на сервере — на случай обрыва потока событий. */
export interface RestoreJobRecord {
  status: 'running' | 'done' | 'failed';
  startedAt: string;
  finishedAt: string | null;
  actorEmail: string;
  result: RestoreResult | null;
  error: RestoreFailureEvent | null;
}

/** Сервер отказался менять базу и объяснил почему. */
export class DatabaseRestoreError extends Error {
  readonly failure: RestoreFailureEvent;

  constructor(failure: RestoreFailureEvent) {
    super(failure.message);
    this.name = 'DatabaseRestoreError';
    this.failure = failure;
  }
}

/** Сервер отказался запускать восстановление (файл не готов, база занята) — база не изменилась. */
export class RestoreRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'RestoreRequestError';
    this.status = status;
  }
}

/** Запрос ушёл, но ответ оборвался: восстановление на сервере продолжается, результат — в last. */
export class DatabaseRestoreStreamError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = 'DatabaseRestoreStreamError';
  }
}

const PATH = '/admin/backup/restore';

function url(suffix = ''): string {
  return `${getApiBaseUrl()}${PATH}${suffix}`;
}

async function requestError(response: Response, fallback: string): Promise<RestoreRequestError> {
  const payload = (await response.json().catch(() => null)) as {
    message?: string | string[];
  } | null;
  const { message } = payload ?? {};
  const text = Array.isArray(message)
    ? message.join(', ')
    : typeof message === 'string' && message
      ? message
      : `${fallback} (${response.status})`;
  return new RestoreRequestError(text, response.status);
}

async function request<T>(path: string, init: RequestInit, fallback: string): Promise<T> {
  const res = await apiFetch(url(path), init);
  if (!res.ok) throw await requestError(res, fallback);
  return res.json() as Promise<T>;
}

/** POST upload — начать загрузку: сервер сообщает размер части и их число. */
export function startRestoreUpload(
  fileName: string,
  sizeBytes: number,
  signal?: AbortSignal
): Promise<RestoreUploadSession> {
  return request(
    '/upload',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName, sizeBytes }),
      signal,
    },
    'Не удалось начать загрузку файла'
  );
}

/**
 * PUT upload/:uploadId/chunk/:index — одна часть файла (multipart, поле chunk).
 * Возвращает номера частей, которых серверу ещё не хватает.
 */
export async function uploadRestoreChunk(
  uploadId: string,
  index: number,
  chunk: Blob,
  signal?: AbortSignal
): Promise<number[]> {
  const form = new FormData();
  form.append('chunk', chunk, 'chunk.bin');
  const res = await apiFetch(
    url(`/upload/${encodeURIComponent(uploadId)}/chunk/${index}`),
    {
      method: 'PUT',
      body: form,
      signal,
    },
    CHUNK_TIMEOUT_MS
  );
  if (!res.ok) throw await requestError(res, 'Часть файла не загрузилась');
  const data = (await res.json()) as { missing?: number[] };
  return data.missing ?? [];
}

/** POST upload/:uploadId/complete — проверить файл и допустить его к восстановлению. */
export function completeRestoreUpload(
  uploadId: string,
  signal?: AbortSignal
): Promise<RestoreUploadInfo> {
  return request(
    `/upload/${encodeURIComponent(uploadId)}/complete`,
    { method: 'POST', signal },
    'Файл не прошёл проверку'
  );
}

/** DELETE upload/:uploadId — отменить загрузку и удалить файл с сервера. */
export async function cancelRestoreUpload(uploadId: string): Promise<void> {
  await request(
    `/upload/${encodeURIComponent(uploadId)}`,
    { method: 'DELETE' },
    'Не удалось удалить файл'
  ).catch(() => undefined);
}

/** GET last — текущее или последнее восстановление на сервере. */
export async function fetchLastRestoreJob(): Promise<RestoreJobRecord | null> {
  const job = await request<RestoreJobRecord | null>(
    '/last',
    { method: 'GET' },
    'Не удалось узнать состояние восстановления'
  );
  return job ?? null;
}

/**
 * POST restore — заменить базу загруженным дампом; сервер отчитывается потоком событий.
 * Последнее событие — результат (done) или причина отказа (failed).
 */
export async function streamDatabaseRestore(
  uploadId: string,
  onEvent: (event: RestoreProgressEvent) => void,
  signal?: AbortSignal
): Promise<RestoreResult> {
  const res = await apiFetch(
    url(),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uploadId }),
      signal,
    },
    RESTORE_TIMEOUT_MS
  );
  if (!res.ok) throw await requestError(res, 'Восстановление не запускается');
  if (!res.body) throw new DatabaseRestoreStreamError('Браузер не поддерживает чтение потока');

  let last: RestoreProgressEvent | null = null;
  const interrupted = () =>
    new DatabaseRestoreStreamError(
      last
        ? `Поток оборвался на этапе «${last.message}»`
        : 'Поток оборвался до начала восстановления'
    );
  try {
    for await (const line of readLines(res.body)) {
      const event = parseEvent(line);
      if (!event) continue;
      last = event;
      onEvent(event);
      if (event.stage === 'done') return event as RestoreResult;
      if (event.stage === 'failed') throw new DatabaseRestoreError(event as RestoreFailureEvent);
    }
  } catch (error) {
    // восстановление нельзя прервать: оно дойдёт до конца на сервере, результат узнается через last
    if (signal?.aborted || error instanceof DatabaseRestoreError) throw error;
    throw interrupted();
  }
  throw interrupted();
}

/** Строки ndjson из тела ответа; строка может быть разорвана на границе блоков. */
async function* readLines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done || value === undefined) break;
      buffer += decoder.decode(value, { stream: true });
      // сообщения сервера — с \n; \r\n тоже допустимы
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) yield line.trim();
    }
    const rest = `${buffer}${decoder.decode()}`.trim();
    if (rest) yield rest;
  } finally {
    // при отмене или ошибке соединение освобождается — сервер увидит отключение клиента
    await Promise.resolve(reader.cancel?.()).catch(() => undefined);
    reader.releaseLock?.();
  }
}

function parseEvent(line: string): RestoreProgressEvent | null {
  if (!line) return null;
  try {
    const event = JSON.parse(line) as RestoreProgressEvent;
    return typeof event?.stage === 'string' && typeof event.message === 'string' ? event : null;
  } catch {
    return null;
  }
}
