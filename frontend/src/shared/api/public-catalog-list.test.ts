import { ApiResponseError, isNotFoundApiError } from '@/shared/lib/api-error';
import { apiFetch } from '@/shared/lib/api-fetch';
import { parseCatalogSearchParams } from '@/shared/lib/catalog/catalog-search-params';

import {
  fetchPublicCatalogFilters,
  fetchPublicCatalogList,
  fetchPublicCatalogPage,
} from './public-catalog-list';

jest.mock('@/shared/lib/api-fetch', () => ({ apiFetch: jest.fn() }));

const apiFetchMock = apiFetch as jest.Mock;
const parsed = parseCatalogSearchParams(new URLSearchParams());

/** Минимальный ответ API — без зависимости от Response в jsdom. */
function apiResponse(status: number, body: unknown = {}): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  } as unknown as Response;
}

describe.each([
  ['fetchPublicCatalogList', fetchPublicCatalogList],
  ['fetchPublicCatalogPage', fetchPublicCatalogPage],
  ['fetchPublicCatalogFilters', fetchPublicCatalogFilters],
])('%s', (_name, fetcher) => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('404 бэкенда → ApiResponseError с кодом 404 (маршрут превратит его в страницу 404)', async () => {
    apiFetchMock.mockResolvedValue(
      apiResponse(404, { message: 'Category with slug no-such not found' })
    );

    const error = await fetcher({ categorySlug: 'no-such', parsed }).catch((e: unknown) => e);

    expect(isNotFoundApiError(error)).toBe(true);
    expect((error as ApiResponseError).message).toBe('Category with slug no-such not found');
  });

  it('другой код → ApiResponseError с тем же кодом и запасным текстом', async () => {
    apiFetchMock.mockResolvedValue(apiResponse(500, 'Internal server error'));

    const error = await fetcher({ categorySlug: 'no-such', parsed }).catch((e: unknown) => e);

    expect(isNotFoundApiError(error)).toBe(false);
    expect(error).toMatchObject({ name: 'ApiResponseError', status: 500 });
  });
});
