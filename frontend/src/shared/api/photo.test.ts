import { apiFetch } from '@/shared/lib/api-fetch';

import type { PhotoCategory, PhotoProject } from './photo';
import { fetchPhotoGalleryInitialData, isMissingPhotoCategory } from './photo';

jest.mock('@/shared/lib/api-fetch', () => ({ apiFetch: jest.fn() }));

const apiFetchMock = apiFetch as jest.Mock;
const API = 'http://localhost:3001/api/v1';

const categories: PhotoCategory[] = [
  { id: 'c1', name: 'Кухни', slug: 'kitchens', description: null, image: null, order: 1 },
  { id: 'c2', name: 'Гардеробные', slug: 'wardrobes', description: null, image: null, order: 2 },
];

/** Минимальный ответ API — без зависимости от Response в jsdom. */
function apiResponse(status: number, body: unknown = {}): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  } as unknown as Response;
}

function mockApi(options: { projects?: unknown; categories?: unknown; categoriesStatus?: number }) {
  apiFetchMock.mockImplementation(async (url: string) => {
    if (url.startsWith(`${API}/photo?`)) return apiResponse(200, options.projects);
    return apiResponse(options.categoriesStatus ?? 200, options.categories);
  });
}

describe('fetchPhotoGalleryInitialData', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('categoriesLoaded = true, когда список категорий получен', async () => {
    mockApi({ projects: { data: [], total: 0, page: 1, limit: 12, totalPages: 0 }, categories });

    const data = await fetchPhotoGalleryInitialData(API, { categorySlugs: ['kitchens'] });

    expect(data).toEqual({
      projects: [],
      categories,
      categoriesLoaded: true,
      totalPages: 0,
      page: 1,
    });
  });

  it('categoriesLoaded = false, когда список категорий не загрузился', async () => {
    mockApi({
      projects: { data: [], total: 0, page: 1, limit: 12, totalPages: 0 },
      categories: { message: 'Internal server error' },
      categoriesStatus: 500,
    });

    const data = await fetchPhotoGalleryInitialData(API, { categorySlugs: ['no-such'] });

    expect(data).toMatchObject({ categories: [], categoriesLoaded: false });
  });

  it('null, когда не загрузились работы', async () => {
    apiFetchMock.mockResolvedValue(apiResponse(500, { message: 'Internal server error' }));

    await expect(fetchPhotoGalleryInitialData(API)).resolves.toBeNull();
  });
});

describe('isMissingPhotoCategory', () => {
  const project = { id: 'p1', categoryId: 'c1' } as PhotoProject;

  it('true: список категорий получен, категории нет и работ нет', () => {
    const data = { projects: [], categories, categoriesLoaded: true, totalPages: 0, page: 1 };

    expect(isMissingPhotoCategory(data, 'no-such')).toBe(true);
  });

  it('false: категория есть, просто в ней пока нет работ', () => {
    const data = { projects: [], categories, categoriesLoaded: true, totalPages: 0, page: 1 };

    expect(isMissingPhotoCategory(data, 'kitchens')).toBe(false);
  });

  it('false: список категорий не загрузился — нет данных, а не «категории нет»', () => {
    const data = { projects: [], categories: [], categoriesLoaded: false, totalPages: 0, page: 1 };

    expect(isMissingPhotoCategory(data, 'no-such')).toBe(false);
  });

  it('false: данных нет совсем', () => {
    expect(isMissingPhotoCategory(null, 'no-such')).toBe(false);
  });

  it('false: работы пришли, хотя категории нет в списке', () => {
    const data = {
      projects: [project],
      categories: [],
      categoriesLoaded: true,
      totalPages: 1,
      page: 1,
    };

    expect(isMissingPhotoCategory(data, 'no-such')).toBe(false);
  });
});
