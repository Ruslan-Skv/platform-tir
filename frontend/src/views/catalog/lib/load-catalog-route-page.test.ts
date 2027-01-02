import { notFound } from 'next/navigation';

import { ApiResponseError } from '@/shared/lib/api-error';
import { parseCatalogSearchParams } from '@/shared/lib/catalog/catalog-search-params';

import { getCatalogPageCached } from './get-catalog-page-cached';
import { loadCatalogRoutePage } from './load-catalog-route-page';

jest.mock('next/navigation', () => ({
  notFound: jest.fn(() => {
    // Такую ошибку бросает настоящий notFound()
    throw new Error('NEXT_HTTP_ERROR_FALLBACK;404');
  }),
}));
jest.mock('./get-catalog-page-cached', () => ({ getCatalogPageCached: jest.fn() }));

const notFoundMock = notFound as jest.Mock;
const getCatalogPageCachedMock = getCatalogPageCached as jest.Mock;

const options = {
  categorySlug: 'no-such',
  parsed: parseCatalogSearchParams(new URLSearchParams()),
  pathname: '/catalog/products/no-such',
  searchQueryString: '',
};

describe('loadCatalogRoutePage', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('404 бэкенда → notFound() (раньше ответ превращался в ошибку и страницу 500)', async () => {
    getCatalogPageCachedMock.mockRejectedValue(
      new ApiResponseError(404, 'Category with slug no-such not found')
    );

    await expect(loadCatalogRoutePage(options)).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
    expect(notFoundMock).toHaveBeenCalledTimes(1);
  });

  it('другой сбой бэкенда — не 404: ошибка идёт дальше, notFound() не вызывается', async () => {
    const error = new ApiResponseError(500, 'Internal server error');
    getCatalogPageCachedMock.mockRejectedValue(error);

    await expect(loadCatalogRoutePage(options)).rejects.toBe(error);
    expect(notFoundMock).not.toHaveBeenCalled();
  });

  it('категория есть → данные страницы и относительный адрес списка', async () => {
    const initialPage = { products: [], total: 30, page: 1, limit: 15, totalPages: 2 };
    getCatalogPageCachedMock.mockResolvedValue(initialPage);

    const route = await loadCatalogRoutePage(options);

    expect(notFoundMock).not.toHaveBeenCalled();
    expect(route).toMatchObject({
      initialPage,
      // NEXT_PUBLIC_SITE_URL не задан — адрес без домена
      listUrl: '/catalog/products/no-such',
      limit: 15,
      pagination: { totalPages: 2 },
    });
  });

  it('адрес списка — с доменом из NEXT_PUBLIC_SITE_URL', async () => {
    getCatalogPageCachedMock.mockResolvedValue({ products: [], total: 0, totalPages: 0 });
    const previous = process.env.NEXT_PUBLIC_SITE_URL;
    process.env.NEXT_PUBLIC_SITE_URL = 'https://example.ru/';

    try {
      const route = await loadCatalogRoutePage({ ...options, searchQueryString: 'page=2' });
      expect(route.listUrl).toBe('https://example.ru/catalog/products/no-such');
    } finally {
      if (previous === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
      else process.env.NEXT_PUBLIC_SITE_URL = previous;
    }
  });
});
