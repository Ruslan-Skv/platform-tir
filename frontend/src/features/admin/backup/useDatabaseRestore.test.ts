/**
 * Логика восстановления из файла: загрузка по частям с повторами, проверка, подтверждение,
 * запасная копия, ход замены базы, обрыв потока событий и отказы сервера.
 */
import { act, renderHook, waitFor } from '@testing-library/react';

import {
  DatabaseBackupCancelledError,
  type DatabaseBackupTarget,
  downloadDatabaseBackup,
} from '@/shared/api/backup/admin-backup';
import { apiFetch } from '@/shared/lib/api-fetch';

import { RESTORE_TIMING, useDatabaseRestore } from './useDatabaseRestore';

jest.mock('@/shared/lib/api-fetch', () => ({ apiFetch: jest.fn() }));
jest.mock('@/shared/api/backup/admin-backup', () => ({
  downloadDatabaseBackup: jest.fn(),
  DatabaseBackupCancelledError: class extends Error {},
}));
jest.mock('@/shared/lib/auth-session', () => ({
  getApiBaseUrl: () => 'http://localhost:3001/api/v1',
}));

const apiFetchMock = apiFetch as jest.Mock;
const downloadMock = downloadDatabaseBackup as jest.Mock;
const API = 'http://localhost:3001/api/v1/admin/backup/restore';

const INFO = {
  uploadId: 'u1',
  fileName: 'копия.sql',
  sizeBytes: 50,
  format: 'plain',
  tables: 272,
  hasMigrationsTable: true,
};
const RESULT = {
  stage: 'done',
  message: 'База восстановлена',
  fileName: 'копия.sql',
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
const JOB_DONE = {
  status: 'done',
  startedAt: '2026-12-21T10:00:00.000Z',
  finishedAt: '2026-12-21T10:02:00.000Z',
  actorEmail: 'sa@example.com',
  result: RESULT,
  error: null,
};
const line = (event: object) => `${JSON.stringify(event)}\n`;

type Handler = (init: RequestInit) => Response | Promise<Response>;

function jsonResponse(body: unknown, status = 200): Response {
  return { ok: status < 400, status, json: async () => body } as unknown as Response;
}

/** Ответ с телом-потоком: без Response/ReadableStream — их нет в jsdom. */
function ndjsonResponse(chunks: string[], breakAfterChunks?: number): Response {
  const queue = [...chunks];
  const encoder = new TextEncoder();
  let read = 0;
  return {
    ok: true,
    status: 200,
    json: async () => ({}),
    body: {
      getReader: () => ({
        read: async () => {
          if (breakAfterChunks !== undefined && read >= breakAfterChunks) {
            throw new TypeError('network error');
          }
          read += 1;
          const chunk = queue.shift();
          return chunk === undefined
            ? { done: true, value: undefined }
            : { done: false, value: encoder.encode(chunk) };
        },
        cancel: async () => undefined,
        releaseLock: () => undefined,
      }),
    },
  } as unknown as Response;
}

/** Ответы сервера по «метод путь»; «POST » — само восстановление. */
function mockApi(handlers: Record<string, Handler>) {
  apiFetchMock.mockImplementation(async (url: string, init: RequestInit) => {
    const handler = handlers[`${init?.method ?? 'GET'} ${String(url).replace(API, '')}`];
    if (!handler) throw new Error(`Нет ответа для ${init?.method} ${url}`);
    return handler(init ?? {});
  });
}

/** Успешная загрузка файла из трёх частей по 20 байт и ни одного прошлого восстановления. */
function uploadHandlers(overrides: Record<string, Handler> = {}): Record<string, Handler> {
  return {
    'POST /upload': () => jsonResponse({ uploadId: 'u1', chunkSize: 20, totalChunks: 3 }),
    'PUT /upload/u1/chunk/0': () => jsonResponse({ missing: [] }),
    'PUT /upload/u1/chunk/1': () => jsonResponse({ missing: [] }),
    'PUT /upload/u1/chunk/2': () => jsonResponse({ missing: [] }),
    'POST /upload/u1/complete': () => jsonResponse(INFO),
    'DELETE /upload/u1': () => jsonResponse({ success: true }),
    'GET /last': () => jsonResponse(null),
    ...overrides,
  };
}

const streamOk: Handler = () =>
  ndjsonResponse([
    line({ stage: 'preparing', message: 'Проверка файла' }),
    line({ stage: 'restoring', message: 'Данные из файла загружаются во временную базу' }),
    line(RESULT),
  ]);

const callsTo = (method: string, path: string) =>
  apiFetchMock.mock.calls.filter(
    ([url, init]) => init.method === method && String(url) === `${API}${path}`
  ) as Array<[string, RequestInit]>;

function dumpFile(size = 50, name = 'копия.sql'): File {
  return new File(['x'.repeat(size)], name, { type: 'application/sql' });
}

/** Крючок с уже загруженным и проверенным файлом. */
async function setup(overrides: Record<string, Handler> = {}) {
  mockApi(uploadHandlers(overrides));
  const hook = renderHook(() => useDatabaseRestore());
  act(() => hook.result.current.selectFile(dumpFile()));
  await waitFor(() => expect(hook.result.current.state.step).toBe('ready'));
  apiFetchMock.mockClear();
  return hook;
}

beforeEach(() => {
  // реальные паузы — секунды и минуты; тестам хватает миллисекунд
  Object.assign(RESTORE_TIMING, {
    retryDelayMs: 1,
    followIntervalMs: 1,
    followStartWaitMs: 40,
    followTimeoutMs: 5000,
  });
  apiFetchMock.mockReset();
  downloadMock.mockReset();
});

describe('useDatabaseRestore: выбор файла', () => {
  it.each(['photo.jpg', 'base.txt'])('%s — не дамп, загрузка не начинается', (name) => {
    mockApi({});
    const hook = renderHook(() => useDatabaseRestore());

    act(() => hook.result.current.selectFile(dumpFile(10, name)));

    expect(hook.result.current.state).toEqual({
      step: 'idle',
      error: expect.stringContaining('Поддерживаются дампы PostgreSQL'),
    });
    expect(apiFetchMock).not.toHaveBeenCalled();
  });

  it('пустой файл и файл больше 4 ГБ отбрасываются до загрузки', () => {
    mockApi({});
    const hook = renderHook(() => useDatabaseRestore());

    act(() => hook.result.current.selectFile(new File([], 'копия.sql')));
    expect(hook.result.current.state).toEqual({ step: 'idle', error: 'Файл пуст' });

    const huge = dumpFile(10);
    Object.defineProperty(huge, 'size', { value: 4 * 1024 ** 3 + 1 });
    act(() => hook.result.current.selectFile(huge));
    expect(hook.result.current.state).toEqual({
      step: 'idle',
      error: 'Файл больше 4 ГБ — восстановите его на сервере скриптом',
    });
    expect(apiFetchMock).not.toHaveBeenCalled();
  });
});

describe('useDatabaseRestore: загрузка файла', () => {
  it('файл уходит частями того размера, что задал сервер, затем проверяется и ждёт подтверждения', async () => {
    mockApi(uploadHandlers());
    const hook = renderHook(() => useDatabaseRestore());

    act(() => hook.result.current.selectFile(dumpFile()));
    expect(hook.result.current.state).toMatchObject({ step: 'uploading', uploadedBytes: 0 });

    await waitFor(() => expect(hook.result.current.state.step).toBe('ready'));

    const [startUrl, startInit] = apiFetchMock.mock.calls[0];
    expect(`${startInit.method} ${startUrl}`).toBe(`POST ${API}/upload`);
    expect(JSON.parse(startInit.body)).toEqual({ fileName: 'копия.sql', sizeBytes: 50 });
    const chunks = apiFetchMock.mock.calls.filter(([, init]) => init.method === 'PUT');
    expect(chunks.map(([url]) => String(url).slice(API.length))).toEqual([
      '/upload/u1/chunk/0',
      '/upload/u1/chunk/1',
      '/upload/u1/chunk/2',
    ]);
    expect(
      chunks
        .map(([, init]) => (init.body as FormData).get('chunk'))
        .map((part) => (part as Blob).size)
    ).toEqual([20, 20, 10]);
    expect(callsTo('POST', '/upload/u1/complete')).toHaveLength(1);
    expect(hook.result.current.state).toEqual({
      step: 'ready',
      file: expect.any(File),
      info: INFO,
      error: null,
    });
  });

  it('прогресс загрузки: сколько байт уже на сервере, из скольких частей', async () => {
    let release: () => void = () => undefined;
    mockApi(
      uploadHandlers({
        'PUT /upload/u1/chunk/2': () =>
          new Promise<Response>((resolve) => {
            release = () => resolve(jsonResponse({ missing: [] }));
          }),
      })
    );
    const hook = renderHook(() => useDatabaseRestore());

    act(() => hook.result.current.selectFile(dumpFile()));

    await waitFor(() =>
      expect(hook.result.current.state).toMatchObject({
        step: 'uploading',
        uploadedBytes: 40,
        totalChunks: 3,
      })
    );
    act(() => release());
    await waitFor(() => expect(hook.result.current.state.step).toBe('ready'));
  });

  it('сбой сети на части — повтор, загрузка доходит до конца', async () => {
    let attempts = 0;
    mockApi(
      uploadHandlers({
        'PUT /upload/u1/chunk/1': () => {
          attempts += 1;
          if (attempts === 1) throw new TypeError('Failed to fetch');
          return jsonResponse({ missing: [] });
        },
      })
    );
    const hook = renderHook(() => useDatabaseRestore());

    act(() => hook.result.current.selectFile(dumpFile()));

    await waitFor(() => expect(hook.result.current.state.step).toBe('ready'));
    expect(attempts).toBe(2);
    expect(callsTo('PUT', '/upload/u1/chunk/1')).toHaveLength(2);
  });

  it('какой-то части не хватило — досылается', async () => {
    mockApi(
      uploadHandlers({
        'PUT /upload/u1/chunk/2': () => jsonResponse({ missing: [0] }),
      })
    );
    const hook = renderHook(() => useDatabaseRestore());

    act(() => hook.result.current.selectFile(dumpFile()));

    await waitFor(() => expect(hook.result.current.state.step).toBe('ready'));
    expect(callsTo('PUT', '/upload/u1/chunk/0')).toHaveLength(2);
  });

  it('сервер отклонил часть — загрузка прекращается с его текстом, файл с сервера удалён', async () => {
    mockApi(
      uploadHandlers({
        'PUT /upload/u1/chunk/0': () =>
          jsonResponse({ message: 'Часть 1: ожидается 20 байт, получено 10' }, 400),
      })
    );
    const hook = renderHook(() => useDatabaseRestore());

    act(() => hook.result.current.selectFile(dumpFile()));

    await waitFor(() =>
      expect(hook.result.current.state).toEqual({
        step: 'idle',
        error: 'Часть 1: ожидается 20 байт, получено 10',
      })
    );
    expect(callsTo('DELETE', '/upload/u1')).toHaveLength(1);
  });

  it('сервер отклонил файл при проверке — причина на месте, файл с сервера удалён', async () => {
    mockApi(
      uploadHandlers({
        'POST /upload/u1/complete': () =>
          jsonResponse({ message: 'Это не дамп PostgreSQL: файл должен начинаться…' }, 400),
      })
    );
    const hook = renderHook(() => useDatabaseRestore());

    act(() => hook.result.current.selectFile(dumpFile()));

    await waitFor(() =>
      expect(hook.result.current.state).toEqual({
        step: 'idle',
        error: 'Это не дамп PostgreSQL: файл должен начинаться…',
      })
    );
    expect(callsTo('DELETE', '/upload/u1')).toHaveLength(1);
  });

  it('отмена загрузки обрывает запрос и удаляет файл с сервера', async () => {
    let chunkSignal: AbortSignal | undefined;
    mockApi(
      uploadHandlers({
        'PUT /upload/u1/chunk/0': (init) => {
          chunkSignal = init.signal ?? undefined;
          return new Promise<Response>(() => undefined);
        },
      })
    );
    const hook = renderHook(() => useDatabaseRestore());

    act(() => hook.result.current.selectFile(dumpFile()));
    await waitFor(() => expect(chunkSignal).toBeDefined());

    act(() => hook.result.current.cancelUpload());

    expect(chunkSignal?.aborted).toBe(true);
    await waitFor(() => expect(hook.result.current.state).toEqual({ step: 'idle', error: null }));
    expect(callsTo('DELETE', '/upload/u1')).toHaveLength(1);
  });

  it('кнопку убрали из шапки — файл, ждавший подтверждения, удаляется с сервера', async () => {
    const hook = await setup();

    hook.unmount();

    await waitFor(() => expect(callsTo('DELETE', '/upload/u1')).toHaveLength(1));
  });
});

describe('useDatabaseRestore: замена базы', () => {
  it('после подтверждения сервер присылает этапы, итог — «база восстановлена»', async () => {
    const hook = await setup({ 'POST ': streamOk });

    await act(async () => {
      await hook.result.current.restore({ target: null, safetyCopy: false });
    });

    expect(hook.result.current.state).toEqual({ step: 'done', result: RESULT });
    expect(downloadMock).not.toHaveBeenCalled();
    expect(JSON.parse(callsTo('POST', '')[0][1].body)).toEqual({ uploadId: 'u1' });
    expect(hook.result.current.lastJob).toBeNull();
  });

  it('текущая база сначала скачивается в выбранную папку, затем идёт восстановление', async () => {
    downloadMock.mockImplementation(async () => ({
      fileName: 'was.sql',
      sizeBytes: 1,
      savedTo: 'directory',
    }));
    const hook = await setup({ 'POST ': streamOk });
    const target: DatabaseBackupTarget = {
      directory: {
        kind: 'directory',
        name: 'Резервные копии',
      } as DatabaseBackupTarget['directory'],
    };
    let running: Promise<void> = Promise.resolve();

    act(() => {
      running = hook.result.current.restore({ target, safetyCopy: true });
    });
    expect(hook.result.current.state).toMatchObject({
      step: 'safety',
      receivedBytes: 0,
      failure: null,
    });
    // пока копия качается, базу никто не трогает
    expect(callsTo('POST', '')).toHaveLength(0);

    await act(async () => {
      await running;
    });

    expect(downloadMock.mock.calls[0][0]).toMatchObject({
      target,
      signal: expect.any(AbortSignal),
    });
    expect(hook.result.current.state).toEqual({ step: 'done', result: RESULT });
  });

  it('запасную копию сохранить не удалось — восстановление не начинается, решение за пользователем', async () => {
    downloadMock.mockRejectedValue(new Error('База сейчас занята другой операцией'));
    const hook = await setup({ 'POST ': streamOk });

    await act(async () => {
      await hook.result.current.restore({ target: null, safetyCopy: true });
    });

    expect(hook.result.current.state).toMatchObject({
      step: 'safety',
      failure: 'База сейчас занята другой операцией',
    });
    expect(callsTo('POST', '')).toHaveLength(0);

    // «Назад»: файл остаётся на сервере, можно поправить папку и подтвердить снова
    act(() => hook.result.current.cancelSafety());
    expect(hook.result.current.state).toMatchObject({ step: 'ready', error: null });
    expect(callsTo('DELETE', '/upload/u1')).toHaveLength(0);
  });

  it('«Всё равно восстановить» — продолжает без запасной копии', async () => {
    downloadMock.mockRejectedValue(new Error('Браузер не поддерживает скачивание потоком'));
    const hook = await setup({ 'POST ': streamOk });
    await act(async () => {
      await hook.result.current.restore({ target: null, safetyCopy: true });
    });

    await act(async () => {
      await hook.result.current.restoreAnyway();
    });

    expect(hook.result.current.state).toEqual({ step: 'done', result: RESULT });
  });

  it('отмена во время запасной копии: база не тронута, возврат к подтверждению', async () => {
    downloadMock.mockImplementation(
      (options: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          options.signal?.addEventListener('abort', () =>
            reject(new DatabaseBackupCancelledError())
          );
        })
    );
    const hook = await setup({ 'POST ': streamOk });
    let running: Promise<void> = Promise.resolve();

    act(() => {
      running = hook.result.current.restore({ target: null, safetyCopy: true });
    });
    act(() => hook.result.current.cancelSafety());
    await act(async () => {
      await running;
    });

    expect(hook.result.current.state).toMatchObject({ step: 'ready', error: null });
    expect(callsTo('POST', '')).toHaveLength(0);
  });

  it('сервер отказался запускать восстановление (база занята) — возврат к подтверждению с текстом', async () => {
    const hook = await setup({
      'POST ': () =>
        jsonResponse({ message: 'Копия базы уже создаётся — дождитесь окончания' }, 409),
    });

    await act(async () => {
      await hook.result.current.restore({ target: null, safetyCopy: false });
    });

    expect(hook.result.current.state).toMatchObject({
      step: 'ready',
      error: 'Копия базы уже создаётся — дождитесь окончания',
    });
  });

  it('файл устарел на сервере — к выбору файла с сообщением', async () => {
    const hook = await setup({
      'POST ': () =>
        jsonResponse({ message: 'Загрузка не найдена или устарела — выберите файл заново' }, 404),
    });

    await act(async () => {
      await hook.result.current.restore({ target: null, safetyCopy: false });
    });

    expect(hook.result.current.state).toEqual({
      step: 'idle',
      error: 'Загрузка не найдена или устарела — выберите файл заново',
    });
  });

  it('сбой до замены базы — причина на месте, рабочая база не тронута, повтор возможен', async () => {
    let attempt = 0;
    const hook = await setup({
      'POST ': () =>
        (attempt += 1) === 1 ? ndjsonResponse([line(FAILURE)]) : streamOk({} as RequestInit),
    });

    await act(async () => {
      await hook.result.current.restore({ target: null, safetyCopy: false });
    });
    expect(hook.result.current.state).toEqual({ step: 'failed', failure: FAILURE, canRetry: true });

    await act(async () => {
      await hook.result.current.retry();
    });
    expect(hook.result.current.state).toEqual({ step: 'done', result: RESULT });
  });

  it('сбой после удаления рабочей базы — повторить нельзя', async () => {
    const broken = {
      ...FAILURE,
      message: 'Рабочая база удалена, но переименовать не удалось',
      databaseReplaced: true,
    };
    const hook = await setup({ 'POST ': () => ndjsonResponse([line(broken)]) });

    await act(async () => {
      await hook.result.current.restore({ target: null, safetyCopy: false });
    });

    expect(hook.result.current.state).toEqual({ step: 'failed', failure: broken, canRetry: false });
  });

  it('поток событий оборвался — восстановление идёт дальше, итог читается из состояния на сервере', async () => {
    let polls = 0;
    const hook = await setup({
      'POST ': () => ndjsonResponse([line({ stage: 'restoring', message: 'Загрузка данных' })], 1),
      // до запроса восстановления не было; опрос 1 — идёт, опрос 2 — готово
      'GET /last': () => {
        polls += 1;
        if (polls === 1) return jsonResponse(null);
        if (polls === 2) return jsonResponse({ ...JOB_DONE, status: 'running', result: null });
        return jsonResponse(JOB_DONE);
      },
    });

    await act(async () => {
      await hook.result.current.restore({ target: null, safetyCopy: false });
    });

    expect(hook.result.current.state).toEqual({ step: 'done', result: RESULT });
    // до запроса и два опроса: «идёт», затем «готово»
    expect(callsTo('GET', '/last')).toHaveLength(3);
  });

  it('запрос до сервера не дошёл — честно сказано, что восстановление не началось', async () => {
    const hook = await setup({
      'POST ': () => ndjsonResponse([line({ stage: 'preparing', message: 'Проверка файла' })], 1),
      // прошлого восстановления не было, и нового не появляется
      'GET /last': () => jsonResponse(null),
    });

    await act(async () => {
      await hook.result.current.restore({ target: null, safetyCopy: false });
    });

    expect(hook.result.current.state).toMatchObject({
      step: 'failed',
      failure: { message: expect.stringContaining('восстановление не началось') },
      canRetry: true,
    });
  });
});

describe('useDatabaseRestore: последнее восстановление', () => {
  it('история на сервере: чужое незавершённое видно до его окончания', async () => {
    const hook = await setup({
      'GET /last': () => jsonResponse({ ...JOB_DONE, status: 'running', result: null }),
    });

    await act(async () => {
      await hook.result.current.refreshLastJob();
    });
    expect(hook.result.current.lastJob).toMatchObject({ status: 'running' });

    act(() => hook.result.current.reset());
    await waitFor(() => expect(hook.result.current.state).toEqual({ step: 'idle', error: null }));
    expect(callsTo('DELETE', '/upload/u1')).toHaveLength(1);
  });
});
