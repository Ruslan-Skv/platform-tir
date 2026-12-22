import { apiFetch } from '@/shared/lib/api-fetch';

import {
  DatabaseRestoreError,
  DatabaseRestoreStreamError,
  RestoreRequestError,
  cancelRestoreUpload,
  completeRestoreUpload,
  fetchLastRestoreJob,
  startRestoreUpload,
  streamDatabaseRestore,
  uploadRestoreChunk,
} from './admin-backup-restore';

jest.mock('@/shared/lib/api-fetch', () => ({ apiFetch: jest.fn() }));
jest.mock('@/shared/lib/auth-session', () => ({
  getApiBaseUrl: () => 'http://localhost:3001/api/v1',
}));

const apiFetchMock = apiFetch as jest.Mock;
const API = 'http://localhost:3001/api/v1/admin/backup/restore';

const CHECKING = { stage: 'preparing', message: 'Проверка файла' };
const LOADING = { stage: 'restoring', message: 'Данные из файла загружаются во временную базу' };
const SWITCHING = { stage: 'switching', message: 'Рабочая база заменяется' };
const RESULT = {
  stage: 'done',
  message: 'База восстановлена',
  fileName: 'platform_tir.sql',
  format: 'plain',
  durationMs: 5000,
  migrations: { missingInDatabase: [], unknownToApp: [] },
};
const FAILURE = {
  stage: 'failed',
  message: 'Дамп не восстановился во временную базу',
  detail: 'ERROR: syntax error',
  databaseReplaced: false,
};

type FakeReader = { read: () => Promise<unknown>; cancel: jest.Mock; releaseLock: jest.Mock };

/** Ответ с телом-потоком: без Response/ReadableStream — их нет в jsdom. */
function streamResponse(
  chunks: string[],
  options: { breakAfterChunks?: number } = {}
): { response: Response; reader: FakeReader } {
  const queue = [...chunks];
  const encoder = new TextEncoder();
  let read = 0;
  const reader: FakeReader = {
    read: async () => {
      if (options.breakAfterChunks !== undefined && read >= options.breakAfterChunks) {
        throw new TypeError('network error');
      }
      read += 1;
      const chunk = queue.shift();
      return chunk === undefined
        ? { done: true, value: undefined }
        : { done: false, value: encoder.encode(chunk) };
    },
    cancel: jest.fn().mockResolvedValue(undefined),
    releaseLock: jest.fn(),
  };
  const response = {
    ok: true,
    status: 200,
    json: async () => ({}),
    body: { getReader: () => reader },
  } as unknown as Response;
  return { response, reader };
}

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

const lines = (...events: object[]) => events.map((event) => `${JSON.stringify(event)}\n`);

beforeEach(() => {
  apiFetchMock.mockReset();
});

describe('загрузка файла восстановления', () => {
  it('начало загрузки: имя и размер файла, от сервера — размер части и их число', async () => {
    const session = { uploadId: 'u1', chunkSize: 20 * 1024 * 1024, totalChunks: 3 };
    apiFetchMock.mockResolvedValue(jsonResponse(session));

    await expect(startRestoreUpload('копия.sql', 62_000_000)).resolves.toEqual(session);

    const [url, init] = apiFetchMock.mock.calls[0];
    expect(url).toBe(`${API}/upload`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ fileName: 'копия.sql', sizeBytes: 62_000_000 });
  });

  it('часть файла уходит multipart-полем chunk, ответ — номера недостающих частей', async () => {
    apiFetchMock.mockResolvedValue(jsonResponse({ missing: [0, 2] }));
    const chunk = new Blob(['abc']);

    await expect(uploadRestoreChunk('u1', 5, chunk)).resolves.toEqual([0, 2]);

    const [url, init, timeoutMs] = apiFetchMock.mock.calls[0];
    expect(url).toBe(`${API}/upload/u1/chunk/5`);
    expect(init.method).toBe('PUT');
    expect(init.body.get('chunk')).toBeInstanceOf(Blob);
    expect(timeoutMs).toBe(10 * 60_000);
  });

  it('проверка файла возвращает сводку дампа', async () => {
    const info = {
      uploadId: 'u1',
      fileName: 'копия.sql',
      sizeBytes: 100,
      format: 'plain',
      tables: 272,
      hasMigrationsTable: true,
    };
    apiFetchMock.mockResolvedValue(jsonResponse(info));

    await expect(completeRestoreUpload('u1')).resolves.toEqual(info);
    expect(apiFetchMock.mock.calls[0][0]).toBe(`${API}/upload/u1/complete`);
    expect(apiFetchMock.mock.calls[0][1].method).toBe('POST');
  });

  it('отмена удаляет файл с сервера; неудача отмены — не ошибка', async () => {
    await cancelRestoreUpload('u1');
    expect(apiFetchMock).toHaveBeenCalledWith(
      `${API}/upload/u1`,
      expect.objectContaining({ method: 'DELETE' })
    );

    apiFetchMock.mockResolvedValue(jsonResponse({ message: 'Не найдено' }, 404));
    await expect(cancelRestoreUpload('gone')).resolves.toBeUndefined();
  });

  it('сервер отказал — текст ошибки и её код', async () => {
    apiFetchMock.mockResolvedValue(
      jsonResponse({ message: ['Файл загружен не полностью', 'Повторите'] }, 400)
    );

    const failure = await startRestoreUpload('копия.sql', 1).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(RestoreRequestError);
    expect(failure).toMatchObject({
      message: 'Файл загружен не полностью, Повторите',
      status: 400,
    });
  });
});

describe('последнее восстановление', () => {
  it('состояние на сервере; null — восстановлений ещё не было', async () => {
    apiFetchMock.mockResolvedValue(
      jsonResponse({ status: 'running', startedAt: '2026-12-21T10:00:00.000Z' })
    );
    await expect(fetchLastRestoreJob()).resolves.toMatchObject({ status: 'running' });
    expect(apiFetchMock.mock.calls[0][0]).toBe(`${API}/last`);

    apiFetchMock.mockResolvedValue(jsonResponse(null));
    await expect(fetchLastRestoreJob()).resolves.toBeNull();
  });
});

describe('streamDatabaseRestore', () => {
  it('ход восстановления приходит событиями, результат — последнее событие', async () => {
    const { response, reader } = streamResponse(
      lines(CHECKING, LOADING, LOADING, SWITCHING, RESULT)
    );
    apiFetchMock.mockResolvedValue(response);
    const onEvent = jest.fn();

    const result = await streamDatabaseRestore('u1', onEvent);

    expect(result).toEqual(RESULT);
    expect(onEvent.mock.calls.map(([event]) => event.stage)).toEqual([
      'preparing',
      'restoring',
      'restoring',
      'switching',
      'done',
    ]);
    const [url, init, timeoutMs] = apiFetchMock.mock.calls[0];
    expect(url).toBe(API);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ uploadId: 'u1' });
    expect(timeoutMs).toBe(2 * 60 * 60_000);
    // ответ дочитан до конца — соединение освобождено
    expect(reader.cancel).toHaveBeenCalledTimes(1);
    expect(reader.releaseLock).toHaveBeenCalledTimes(1);
  });

  it('событие, разорванное на границе блоков, читается целиком', async () => {
    const { response } = streamResponse([
      `${JSON.stringify(CHECKING).slice(0, 20)}`,
      `${JSON.stringify(CHECKING).slice(20)}\r\n${'  '}`,
      ...lines(RESULT).map((line) => line.trim()),
    ]);
    apiFetchMock.mockResolvedValue(response);
    const onEvent = jest.fn();

    await streamDatabaseRestore('u1', onEvent);

    expect(onEvent).toHaveBeenNthCalledWith(1, CHECKING);
    expect(onEvent).toHaveBeenNthCalledWith(2, RESULT);
  });

  it('сервер сообщил о сбое — событие failed с причиной', async () => {
    const { response } = streamResponse(lines(CHECKING, LOADING, FAILURE));
    apiFetchMock.mockResolvedValue(response);

    const failure = await streamDatabaseRestore('u1', () => undefined).catch(
      (error: unknown) => error
    );

    expect(failure).toBeInstanceOf(DatabaseRestoreError);
    expect(failure).toMatchObject({ message: FAILURE.message, failure: FAILURE });
  });

  it('соединение оборвалось — восстановление идёт дальше, результат узнается отдельно', async () => {
    const { response, reader } = streamResponse(lines(CHECKING, LOADING, LOADING), {
      breakAfterChunks: 3,
    });
    apiFetchMock.mockResolvedValue(response);

    const failure = await streamDatabaseRestore('u1', () => undefined).catch(
      (error: unknown) => error
    );

    expect(failure).toBeInstanceOf(DatabaseRestoreStreamError);
    expect(failure).toMatchObject({
      message: `Поток оборвался на этапе «${LOADING.message}»`,
    });
    expect(reader.cancel).toHaveBeenCalledTimes(1);
  });

  it('сервер не запустил восстановление (база занята) — отказ с текстом, без события failed', async () => {
    apiFetchMock.mockResolvedValue(
      jsonResponse({ message: 'Идёт восстановление базы — дождитесь его окончания' }, 409)
    );
    const onEvent = jest.fn();

    const failure = await streamDatabaseRestore('u1', onEvent).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(RestoreRequestError);
    expect(failure).toMatchObject({
      message: 'Идёт восстановление базы — дождитесь его окончания',
      status: 409,
    });
    expect(onEvent).not.toHaveBeenCalled();
  });
});
