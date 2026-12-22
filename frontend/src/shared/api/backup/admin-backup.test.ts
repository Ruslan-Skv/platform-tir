import { apiFetch } from '@/shared/lib/api-fetch';
import { ensureFreshAccessToken } from '@/shared/lib/auth-session';

import {
  DatabaseBackupCancelledError,
  type DatabaseBackupTarget,
  downloadDatabaseBackup,
  isCompleteDatabaseDump,
  parseBackupFileName,
} from './admin-backup';
import { BackupDirectoryAccessError } from './backup-file-target';

jest.mock('@/shared/lib/api-fetch', () => ({ apiFetch: jest.fn() }));
jest.mock('@/shared/lib/auth-session', () => ({
  ensureFreshAccessToken: jest.fn().mockResolvedValue(undefined),
  getApiBaseUrl: () => 'http://localhost:3001/api/v1',
  getStoredAccessToken: () => 'token-1',
}));

const apiFetchMock = apiFetch as jest.Mock;
const API = 'http://localhost:3001/api/v1';
const COMPLETE = '--\r\n-- PostgreSQL database dump complete\r\n--\r\n\\unrestrict ABCDEF\r\n';
const FILE_NAME = 'platform_tir_2026-12-21_15-30.sql';

const anchorClickMock = jest
  .spyOn(HTMLAnchorElement.prototype, 'click')
  .mockImplementation(() => {});
const createObjectUrlMock = jest.fn(() => 'blob:database-backup');
const revokeObjectUrlMock = jest.fn();

/** Ответ с телом-потоком: без Response/ReadableStream — их нет в jsdom. */
let lastReader: { read: () => Promise<unknown>; cancel: jest.Mock } | null = null;

function streamResponse(
  chunks: string[],
  options: { headers?: Record<string, string>; failAfterChunks?: number } = {}
): Response {
  const queue = [...chunks];
  let read = 0;
  const reader = {
    read: async () => {
      if (options.failAfterChunks !== undefined && read >= options.failAfterChunks) {
        throw new TypeError('network error');
      }
      read += 1;
      const chunk = queue.shift();
      return chunk === undefined
        ? { done: true, value: undefined }
        : { done: false, value: toBytes(chunk) };
    },
    cancel: jest.fn().mockResolvedValue(undefined),
  };
  lastReader = reader;
  return {
    ok: true,
    status: 200,
    headers: { get: (name: string) => options.headers?.[name.toLowerCase()] ?? null },
    body: { getReader: () => reader },
  } as unknown as Response;
}

/** Папка, выбранная пользователем: записи в файл запоминаются вызовами. */
function createDirectoryTarget(
  options: { permission?: PermissionState; requestResult?: PermissionState } = {}
) {
  const write = jest.fn().mockResolvedValue(undefined);
  const close = jest.fn().mockResolvedValue(undefined);
  const abort = jest.fn().mockResolvedValue(undefined);
  const createWritable = jest.fn().mockResolvedValue({ write, close, abort });
  const getFileHandle = jest.fn().mockResolvedValue({ createWritable });
  const directory = {
    kind: 'directory',
    name: 'Резервные копии',
    queryPermission: jest.fn().mockResolvedValue(options.permission ?? 'granted'),
    requestPermission: jest.fn().mockResolvedValue(options.requestResult ?? 'granted'),
    getFileHandle,
  };
  return {
    target: { directory } as DatabaseBackupTarget,
    getFileHandle,
    createWritable,
    requestPermission: directory.requestPermission,
    write,
    close,
    abort,
  };
}

/** Тестовые строки — ASCII, поэтому кодирование простое. */
function toBytes(text: string): Uint8Array {
  return Uint8Array.from(text, (char) => char.charCodeAt(0));
}

beforeEach(() => {
  anchorClickMock.mockClear();
  apiFetchMock.mockReset();
  lastReader = null;
  URL.createObjectURL = createObjectUrlMock;
  URL.revokeObjectURL = revokeObjectUrlMock;
});

describe('parseBackupFileName', () => {
  it('берёт имя файла из Content-Disposition', () => {
    expect(parseBackupFileName(`attachment; filename="${FILE_NAME}"`)).toBe(FILE_NAME);
  });

  it('без заголовка — запасное имя', () => {
    expect(parseBackupFileName(null)).toMatch(/^database_\d{4}-\d{2}-\d{2}\.sql$/);
  });
});

describe('isCompleteDatabaseDump', () => {
  it('дамп с завершающей строкой и \\unrestrict после неё — полный', () => {
    expect(isCompleteDatabaseDump(COMPLETE)).toBe(true);
  });

  it('без завершающей строки дамп оборван', () => {
    expect(isCompleteDatabaseDump('-- PostgreSQL database dump\nCOPY public.users;\n')).toBe(false);
  });
});

describe('downloadDatabaseBackup', () => {
  it('скачивает дамп и сохраняет файл под именем с сервера', async () => {
    const chunks = ['-- PostgreSQL database dump\n', 'COPY public.users;\n', COMPLETE];
    apiFetchMock.mockResolvedValue(
      streamResponse(chunks, {
        headers: { 'content-disposition': `attachment; filename="${FILE_NAME}"` },
      })
    );
    const onProgress = jest.fn();
    const sizeBytes = toBytes(chunks.join('')).byteLength;

    const result = await downloadDatabaseBackup({ onProgress });

    expect(apiFetchMock).toHaveBeenCalledWith(
      `${API}/admin/backup/database`,
      { headers: { Authorization: 'Bearer token-1' }, signal: undefined },
      30 * 60_000
    );
    expect(result).toEqual({
      fileName: FILE_NAME,
      sizeBytes,
      savedTo: 'downloads',
      directoryName: undefined,
    });
    expect(onProgress).toHaveBeenLastCalledWith(sizeBytes);
    expect(ensureFreshAccessToken).toHaveBeenCalled();
    expect(anchorClickMock).toHaveBeenCalledTimes(1);
    expect(anchorClickMock.mock.instances[0].download).toBe(FILE_NAME);
  });

  it('в выбранную папку файл пишется по мере получения, без скачивания браузером', async () => {
    const chunks = ['-- PostgreSQL database dump\n', 'COPY public.users;\n', COMPLETE];
    apiFetchMock.mockResolvedValue(
      streamResponse(chunks, {
        headers: { 'content-disposition': `attachment; filename="${FILE_NAME}"` },
      })
    );
    const fixture = createDirectoryTarget();
    const target = fixture.target;

    const result = await downloadDatabaseBackup({ target });

    expect(fixture.getFileHandle).toHaveBeenCalledWith(FILE_NAME, { create: true });
    expect(fixture.write.mock.calls.map(([chunk]) => chunk)).toEqual(chunks.map(toBytes));
    expect(fixture.close).toHaveBeenCalledTimes(1);
    expect(fixture.abort).not.toHaveBeenCalled();
    expect(anchorClickMock).not.toHaveBeenCalled();
    expect(result).toEqual({
      fileName: FILE_NAME,
      sizeBytes: toBytes(chunks.join('')).byteLength,
      savedTo: 'directory',
      directoryName: 'Резервные копии',
    });
  });

  it('оборванный дамп не остаётся в выбранной папке недописанным файлом', async () => {
    apiFetchMock.mockResolvedValue(streamResponse(['-- PostgreSQL database dump\n', 'COPY x;\n']));
    const fixture = createDirectoryTarget();
    const target = fixture.target;

    await expect(downloadDatabaseBackup({ target })).rejects.toThrow('Дамп оборван');
    expect(fixture.abort).toHaveBeenCalledTimes(1);
    expect(fixture.close).not.toHaveBeenCalled();
  });

  it('обрыв соединения и отмена — запись в папку сбрасывается', async () => {
    apiFetchMock.mockResolvedValue(
      streamResponse(['-- PostgreSQL database dump\n', 'COPY x;\n'], { failAfterChunks: 1 })
    );
    const fixture = createDirectoryTarget();
    const target = fixture.target;

    await expect(downloadDatabaseBackup({ target })).rejects.toThrow('Соединение оборвалось');
    expect(fixture.abort).toHaveBeenCalledTimes(1);

    const controller = new AbortController();
    const cancelled = createDirectoryTarget();
    apiFetchMock.mockImplementation(async () => {
      controller.abort();
      return streamResponse(['-- PostgreSQL database dump\n']);
    });
    await expect(
      downloadDatabaseBackup({ target: cancelled.target, signal: controller.signal })
    ).rejects.toBeInstanceOf(DatabaseBackupCancelledError);
    expect(cancelled.abort).toHaveBeenCalledTimes(1);
  });

  it('нет права записи в папку — файл не создаётся, доступ к ответу освобождается', async () => {
    apiFetchMock.mockResolvedValue(streamResponse([COMPLETE]));
    const fixture = createDirectoryTarget({ permission: 'denied', requestResult: 'denied' });
    const target = fixture.target;

    await expect(downloadDatabaseBackup({ target })).rejects.toBeInstanceOf(
      BackupDirectoryAccessError
    );
    expect(fixture.requestPermission).toHaveBeenCalledTimes(1);
    expect(fixture.getFileHandle).not.toHaveBeenCalled();
    expect(lastReader?.cancel).toHaveBeenCalledTimes(1);
  });

  it('папка недоступна при открытии файла (NotAllowedError) — та же понятная ошибка', async () => {
    apiFetchMock.mockResolvedValue(streamResponse([COMPLETE]));
    const fixture = createDirectoryTarget();
    const target = fixture.target;
    fixture.createWritable.mockRejectedValue(new DOMException('denied', 'NotAllowedError'));

    await expect(downloadDatabaseBackup({ target })).rejects.toThrow(
      'Нет доступа к выбранной папке'
    );
    expect(lastReader?.cancel).toHaveBeenCalledTimes(1);
  });

  it('завершающая строка разорвана на границе блоков — дамп всё равно распознан', async () => {
    apiFetchMock.mockResolvedValue(
      streamResponse([
        `${'x'.repeat(10_000)}\n--\r\n-- PostgreSQL database dump compl`,
        `ete\r\n--\r\n\\unrestrict ABCDEF\r\n`,
      ])
    );

    const result = await downloadDatabaseBackup();

    expect(result.sizeBytes).toBeGreaterThan(10_000);
    expect(anchorClickMock).toHaveBeenCalledTimes(1);
  });

  it('оборванный дамп не сохраняется', async () => {
    apiFetchMock.mockResolvedValue(streamResponse(['-- PostgreSQL database dump\n', 'COPY x;\n']));

    await expect(downloadDatabaseBackup()).rejects.toThrow('Дамп оборван');
    expect(anchorClickMock).not.toHaveBeenCalled();
  });

  it('ошибка сервера — текст ошибки на месте', async () => {
    apiFetchMock.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ message: 'База сейчас занята' }),
    } as unknown as Response);

    await expect(downloadDatabaseBackup()).rejects.toThrow('База сейчас занята');
  });

  it('отмена пользователем — не ошибка', async () => {
    const controller = new AbortController();
    apiFetchMock.mockImplementation(async () => {
      controller.abort();
      return streamResponse(['-- PostgreSQL database dump\n']);
    });

    await expect(downloadDatabaseBackup({ signal: controller.signal })).rejects.toBeInstanceOf(
      DatabaseBackupCancelledError
    );
    expect(anchorClickMock).not.toHaveBeenCalled();
  });

  it('обрыв соединения — понятный текст', async () => {
    apiFetchMock.mockResolvedValue(
      streamResponse(['-- PostgreSQL database dump\n', 'COPY x;\n'], { failAfterChunks: 1 })
    );

    await expect(downloadDatabaseBackup()).rejects.toThrow('Соединение оборвалось');
    expect(anchorClickMock).not.toHaveBeenCalled();
  });
});
