import { ApiResponseError, apiFetchLookup, isNotFoundApiError } from './api-error';
import { apiFetch } from './api-fetch';

jest.mock('./api-fetch', () => ({ apiFetch: jest.fn() }));

const apiFetchMock = apiFetch as jest.Mock;

/** Минимальный ответ API — без зависимости от Response в jsdom. */
function apiResponse(status: number, body: unknown = {}): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  } as unknown as Response;
}

describe('apiFetchLookup', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('404 → not-found', async () => {
    apiFetchMock.mockResolvedValue(apiResponse(404, { message: 'Категория не найдена' }));

    await expect(apiFetchLookup('http://api/x')).resolves.toEqual({ status: 'not-found' });
  });

  it('200 → found с данными ответа', async () => {
    apiFetchMock.mockResolvedValue(apiResponse(200, { id: '1', name: 'Запись' }));

    await expect(apiFetchLookup('http://api/x')).resolves.toEqual({
      status: 'found',
      data: { id: '1', name: 'Запись' },
    });
  });

  it('500 → failed, а не «записи нет»', async () => {
    apiFetchMock.mockResolvedValue(apiResponse(500, { message: 'Internal server error' }));

    await expect(apiFetchLookup('http://api/x')).resolves.toEqual({ status: 'failed' });
  });

  it('сетевая ошибка → failed', async () => {
    apiFetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(apiFetchLookup('http://api/x')).resolves.toEqual({ status: 'failed' });
  });

  it('передаёт init в apiFetch', async () => {
    apiFetchMock.mockResolvedValue(apiResponse(200, { id: '1' }));

    await apiFetchLookup('http://api/x', { next: { revalidate: 60 } });

    expect(apiFetchMock).toHaveBeenCalledWith('http://api/x', { next: { revalidate: 60 } });
  });
});

describe('isNotFoundApiError', () => {
  it('true только для ApiResponseError с кодом 404', () => {
    expect(isNotFoundApiError(new ApiResponseError(404, 'Категория не найдена'))).toBe(true);
  });

  it('false для других кодов и обычных ошибок', () => {
    expect(isNotFoundApiError(new ApiResponseError(500, 'Internal server error'))).toBe(false);
    expect(isNotFoundApiError(new Error('Category with slug no-such not found'))).toBe(false);
    expect(isNotFoundApiError(null)).toBe(false);
  });
});
