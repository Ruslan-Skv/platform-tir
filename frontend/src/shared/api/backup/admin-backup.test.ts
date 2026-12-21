import { apiFetch } from '@/shared/lib/api-fetch';
import { ensureFreshAccessToken } from '@/shared/lib/auth-session';

import {
  DatabaseBackupCancelledError,
  downloadDatabaseBackup,
  isCompleteDatabaseDump,
  parseBackupFileName,
} from './admin-backup';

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
function streamResponse(
  chunks: string[],
  options: { headers?: Record<string, string>; failAfterChunks?: number } = {}
): Response {
  const queue = [...chunks];
  let read = 0;
  return {
    ok: true,
    status: 200,
    headers: { get: (name: string) => options.headers?.[name.toLowerCase()] ?? null },
    body: {
      getReader: () => ({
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
      }),
    },
  } as unknown as Response;
}

/** Тестовые строки — ASCII, поэтому кодирование простое. */
function toBytes(text: string): Uint8Array {
  return Uint8Array.from(text, (char) => char.charCodeAt(0));
}

beforeEach(() => {
  anchorClickMock.mockClear();
  apiFetchMock.mockReset();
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
    expect(result).toEqual({ fileName: FILE_NAME, sizeBytes });
    expect(onProgress).toHaveBeenLastCalledWith(sizeBytes);
    expect(ensureFreshAccessToken).toHaveBeenCalled();
    expect(anchorClickMock).toHaveBeenCalledTimes(1);
    expect(anchorClickMock.mock.instances[0].download).toBe(FILE_NAME);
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
