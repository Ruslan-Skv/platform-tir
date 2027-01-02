import { notFound } from 'next/navigation';

import { apiFetchLookup } from '@/shared/lib/api-error';
import { ProductDetailPage } from '@/views/product/ui/ProductDetailPage';

import ProductPageRoute, { generateProductMetadata } from './product-page-route';

jest.mock('next/navigation', () => ({
  notFound: jest.fn(() => {
    throw new Error('NEXT_HTTP_ERROR_FALLBACK;404');
  }),
}));
jest.mock('@/shared/lib/api-error', () => ({ apiFetchLookup: jest.fn() }));
jest.mock('@/views/product/ui/ProductDetailPage', () => ({ ProductDetailPage: () => null }));
// Название компании — из профиля на сервере; в тесте оно задано явно
jest.mock('@/shared/lib/seo', () => ({
  ...jest.requireActual('@/shared/lib/seo'),
  fetchSiteTexts: jest.fn(async () => ({
    siteName: 'Тестовая компания',
    inCity: '',
    ogImage: { url: '/images/og-default.jpg', width: 1200, height: 630 },
  })),
}));

const notFoundMock = notFound as jest.Mock;
const lookupMock = apiFetchLookup as jest.Mock;

const props = { params: Promise.resolve({ slug: 'no-such' }) };
const product = {
  id: '1',
  name: 'Дверь Белая',
  slug: 'no-such',
  description: '<p>Описание</p>',
  price: '10000',
  stock: 1,
  images: ['/uploads/products/door.jpg'],
  isNew: false,
  isFeatured: false,
  category: { id: 'c1', name: 'Межкомнатные двери', slug: 'interior-doors', parent: null },
};

describe('страница товара', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('404 бэкенда → notFound() (раньше заглушка отдавала 200)', async () => {
    lookupMock.mockResolvedValue({ status: 'not-found' });

    await expect(ProductPageRoute(props)).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
  });

  it('сбой бэкенда — не 404: страница рендеруется как обычно', async () => {
    lookupMock.mockResolvedValue({ status: 'failed' });

    const page = await ProductPageRoute(props);

    expect(notFoundMock).not.toHaveBeenCalled();
    expect(page.props).toEqual({ slug: 'no-such' });
  });

  it('товар есть → страница товара', async () => {
    lookupMock.mockResolvedValue({ status: 'found', data: product });

    const page = await ProductPageRoute(props);

    expect(notFoundMock).not.toHaveBeenCalled();
    expect(page.type).toBe(ProductDetailPage);
  });

  it('запрашивает товар по slug без кэша', async () => {
    lookupMock.mockResolvedValue({ status: 'found', data: product });

    await ProductPageRoute(props);

    expect(lookupMock).toHaveBeenCalledWith('http://localhost:3001/api/v1/products/slug/no-such', {
      cache: 'no-store',
    });
  });
});

describe('метаданные товара', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('404 бэкенда → заголовок общей страницы 404', async () => {
    lookupMock.mockResolvedValue({ status: 'not-found' });

    await expect(generateProductMetadata(props)).resolves.toEqual({
      title: 'Страница не найдена',
    });
  });

  it('сбой бэкенда → прежний запасной заголовок', async () => {
    lookupMock.mockResolvedValue({ status: 'failed' });

    await expect(generateProductMetadata(props)).resolves.toEqual({
      // Название компании к заголовку добавляет template корневого layout
      title: 'Товар не найден',
      description: 'Запрашиваемый товар не найден',
    });
  });

  it('товар есть → title, description и OG-картинка товара', async () => {
    lookupMock.mockResolvedValue({ status: 'found', data: product });

    const metadata = await generateProductMetadata(props);

    expect(metadata).toMatchObject({
      title: 'Дверь Белая - Межкомнатные двери',
      // В Open Graph template не действует — название компании добавляем сами
      openGraph: {
        title: 'Дверь Белая - Межкомнатные двери | Тестовая компания',
        type: 'website',
        images: [{ url: '/uploads/products/door.jpg' }],
      },
    });
    expect(metadata.description).toContain('Купить Дверь Белая в категории Межкомнатные двери');
    expect(metadata.description).toContain('Тестовая компания');
  });

  it('SEO-заголовок из админки идёт как есть — без добавления названия компании', async () => {
    lookupMock.mockResolvedValue({
      status: 'found',
      data: { ...product, seoTitle: 'Купить белую дверь' },
    });

    const metadata = await generateProductMetadata(props);

    expect(metadata).toMatchObject({
      title: { absolute: 'Купить белую дверь' },
      openGraph: { title: 'Купить белую дверь' },
    });
  });
});
