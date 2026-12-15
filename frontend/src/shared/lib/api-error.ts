import { apiFetch } from './api-fetch';

/**
 * true, если fetch не дошёл до ответа сервера (часто «Failed to fetch» / CORS / неверный URL).
 * Это не HTTP 403 от Nest — на 403 fetch обычно возвращает res с телом JSON.
 */
export function isNetworkFetchError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const m = err.message.toLowerCase();
  return (
    m.includes('failed to fetch') ||
    m.includes('load failed') ||
    m.includes('networkerror') ||
    m.includes('network request failed')
  );
}

/**
 * Извлекает текст ошибки из тела ответа NestJS (message: string | string[]).
 */
export function getApiErrorMessage(data: unknown, fallback: string): string {
  if (!data || typeof data !== 'object') {
    return fallback;
  }
  const msg = (data as { message?: unknown }).message;
  if (typeof msg === 'string' && msg.trim()) {
    return msg.trim();
  }
  if (Array.isArray(msg)) {
    const parts = msg.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
    if (parts.length > 0) {
      return parts.join(' ');
    }
  }
  return fallback;
}

/**
 * Ответ API с кодом ошибки. `status` даёт вызывающему коду различить «записи нет» (404)
 * и сбой: первое — это 404 страницы, второе — нет.
 */
export class ApiResponseError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiResponseError';
    this.status = status;
  }
}

export function isNotFoundApiError(error: unknown): boolean {
  return error instanceof ApiResponseError && error.status === 404;
}

/** Результат запроса записи по адресу: «записи нет» (404) отличается от сбоя. */
export type ApiLookupResult<T> =
  | { status: 'found'; data: T }
  | { status: 'not-found' }
  | { status: 'failed' };

/**
 * GET записи для серверного маршрута. Сбой бэкенда не превращается в «записи нет»: страница
 * отрисовывается как обычно, и авария не делает живые страницы 404 для поисковиков.
 */
export async function apiFetchLookup<T>(
  url: string,
  init?: RequestInit
): Promise<ApiLookupResult<T>> {
  try {
    const res = await apiFetch(url, init);
    if (res.status === 404) return { status: 'not-found' };
    if (!res.ok) return { status: 'failed' };
    return { status: 'found', data: (await res.json()) as T };
  } catch {
    return { status: 'failed' };
  }
}
