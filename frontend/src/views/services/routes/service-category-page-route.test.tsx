import { notFound } from 'next/navigation';

import { apiFetchLookup } from '@/shared/lib/api-error';
import { ServiceCategoryPage } from '@/views/services/ui/ServiceCategoryPage';

import ServiceCategoryPageRoute, {
  generateServiceCategoryMetadata,
} from './service-category-page-route';

jest.mock('next/navigation', () => ({
  notFound: jest.fn(() => {
    throw new Error('NEXT_HTTP_ERROR_FALLBACK;404');
  }),
}));
jest.mock('@/shared/lib/api-error', () => ({ apiFetchLookup: jest.fn() }));
jest.mock('@/views/services/ui/ServiceCategoryPage', () => ({ ServiceCategoryPage: () => null }));

const notFoundMock = notFound as jest.Mock;
const lookupMock = apiFetchLookup as jest.Mock;

const props = { params: Promise.resolve({ slug: 'no-such' }) };

describe('страница категории услуг', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('404 бэкенда → notFound() (раньше страница с заглушкой отдавала 200)', async () => {
    lookupMock.mockResolvedValue({ status: 'not-found' });

    await expect(ServiceCategoryPageRoute(props)).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
  });

  it('сбой бэкенда — не 404: страница рендеруется как обычно', async () => {
    lookupMock.mockResolvedValue({ status: 'failed' });

    const page = await ServiceCategoryPageRoute(props);

    expect(notFoundMock).not.toHaveBeenCalled();
    expect(page.props).toEqual({ slug: 'no-such' });
  });

  it('категория есть → страница категории', async () => {
    lookupMock.mockResolvedValue({ status: 'found', data: { name: 'Малярные работы' } });

    const page = await ServiceCategoryPageRoute(props);

    expect(notFoundMock).not.toHaveBeenCalled();
    expect(page.type).toBe(ServiceCategoryPage);
  });

  it('запрашивает категорию по slug', async () => {
    lookupMock.mockResolvedValue({ status: 'found', data: { name: 'Малярные работы' } });

    await ServiceCategoryPageRoute(props);

    expect(lookupMock).toHaveBeenCalledWith(
      'http://localhost:3001/api/v1/service-catalog/categories/no-such',
      { next: { revalidate: 60 } }
    );
  });
});

describe('метаданные категории услуг', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('категория есть → name и description из админки', async () => {
    lookupMock.mockResolvedValue({
      status: 'found',
      data: { name: 'Малярные работы', description: 'Стены и потолки под покраску' },
    });

    await expect(generateServiceCategoryMetadata(props)).resolves.toEqual({
      title: 'Малярные работы | Ремонт квартир | Территория интерьерных решений',
      description: 'Стены и потолки под покраску',
    });
  });

  it('без description → запасный текст из названия категории', async () => {
    lookupMock.mockResolvedValue({ status: 'found', data: { name: 'Малярные работы' } });

    const metadata = await generateServiceCategoryMetadata(props);

    expect(metadata.description).toBe('Виды работ: Малярные работы');
  });

  it('404 бэкенда → заголовок общей страницы 404', async () => {
    lookupMock.mockResolvedValue({ status: 'not-found' });

    await expect(generateServiceCategoryMetadata(props)).resolves.toEqual({
      title: 'Страница не найдена',
    });
  });

  it('сбой бэкенда → прежний запасной заголовок', async () => {
    lookupMock.mockResolvedValue({ status: 'failed' });

    await expect(generateServiceCategoryMetadata(props)).resolves.toEqual({
      title: 'Ремонт квартир | Территория интерьерных решений',
    });
  });
});
