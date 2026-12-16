import { serverFetch } from '@/shared/lib/fetch-with-timeout';
import { getServerApiBaseUrl } from '@/shared/lib/server-api-base-url';

import { SITE_SEO_CACHE_TAG, fetchSiteSeo, toSiteSeo } from './site-seo';

jest.mock('@/shared/lib/fetch-with-timeout', () => ({ serverFetch: jest.fn() }));
jest.mock('@/shared/lib/server-api-base-url', () => ({
  getServerApiBaseUrl: () => 'http://backend:3001/api/v1',
}));

const serverFetchMock = serverFetch as jest.Mock;

const response = (ok: boolean, data: unknown) => ({ ok, json: async () => data });

describe('fetchSiteSeo — SEO главной страницы для SSR', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('запрашивает публичный эндпоинт через внутренний адрес бэкенда, кэшируя по тегу', async () => {
    serverFetchMock.mockResolvedValue(
      response(true, { metaTitle: '  Заголовок  ', metaDescription: ' Описание ' })
    );

    expect(await fetchSiteSeo()).toEqual({
      metaTitle: 'Заголовок',
      metaDescription: 'Описание',
    });
    expect(serverFetchMock).toHaveBeenCalledWith('http://backend:3001/api/v1/site-seo', {
      next: { revalidate: 300, tags: [SITE_SEO_CACHE_TAG] },
    });
    expect(getServerApiBaseUrl).toBeDefined();
  });

  it('бэкенд ответил ошибкой — null: страница останется со значениями по умолчанию', async () => {
    serverFetchMock.mockResolvedValue(response(false, { message: 'Cannot GET /site-seo' }));

    expect(await fetchSiteSeo()).toBeNull();
  });

  it('запрос не прошёл — null', async () => {
    serverFetchMock.mockRejectedValue(new Error('Бэкенд недоступен'));

    expect(await fetchSiteSeo()).toBeNull();
  });

  it('ответ без заполненных полей — null', async () => {
    serverFetchMock.mockResolvedValue(
      response(true, { metaTitle: '   ', metaDescription: 'Описание' })
    );

    expect(await fetchSiteSeo()).toBeNull();
  });
});

describe('toSiteSeo', () => {
  it('обрезает края и не дополняет пустые поля', () => {
    expect(toSiteSeo({ metaTitle: ' Заголовок ', metaDescription: 'Описание' })).toEqual({
      metaTitle: 'Заголовок',
      metaDescription: 'Описание',
    });
    expect(toSiteSeo({ metaTitle: 'Заголовок' })).toBeNull();
    expect(toSiteSeo(null)).toBeNull();
    expect(toSiteSeo('строка')).toBeNull();
  });
});
