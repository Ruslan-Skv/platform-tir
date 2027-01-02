import { notFound } from 'next/navigation';

import { apiFetchLookup } from '@/shared/lib/api-error';
import { BlogPostPage } from '@/views/blog/ui/BlogPostPage';

import BlogPostPageRoute, { generateBlogPostMetadata } from './blog-post-page-route';

jest.mock('next/navigation', () => ({
  notFound: jest.fn(() => {
    throw new Error('NEXT_HTTP_ERROR_FALLBACK;404');
  }),
}));
jest.mock('@/shared/lib/api-error', () => ({ apiFetchLookup: jest.fn() }));
jest.mock('@/views/blog/ui/BlogPostPage', () => ({ BlogPostPage: () => null }));
// Название компании — из профиля на сервере; в тесте оно задано явно
jest.mock('@/shared/lib/seo', () => ({
  ...jest.requireActual('@/shared/lib/seo'),
  fetchSiteTexts: jest.fn(async () => ({
    siteName: 'Тестовая компания',
    inCity: '',
    ogImage: { url: '/images/og-default.jpg', width: 1200, height: 630 },
  })),
}));

const SITE_NAME = 'Тестовая компания';

const notFoundMock = notFound as jest.Mock;
const lookupMock = apiFetchLookup as jest.Mock;

const props = { params: Promise.resolve({ slug: 'no-such' }) };
const post = {
  id: '1',
  title: 'Как выбрать дверь',
  slug: 'no-such',
  content: '<p>Текст записи</p>',
  excerpt: 'Анонс записи',
  featuredImage: null,
  featuredImageAlt: 'Дверь',
  publishedAt: '2026-01-02T10:00:00.000Z',
  seoTitle: null,
  seoDescription: null,
};

describe('страница записи', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('404 бэкенда → notFound() (раньше заглушка отдавала 200)', async () => {
    lookupMock.mockResolvedValue({ status: 'not-found' });

    await expect(BlogPostPageRoute(props)).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
  });

  it('сбой бэкенда — не 404: страница рендеруется как обычно', async () => {
    lookupMock.mockResolvedValue({ status: 'failed' });

    const page = await BlogPostPageRoute(props);

    expect(notFoundMock).not.toHaveBeenCalled();
    expect(page.props).toEqual({ slug: 'no-such' });
  });

  it('запись есть → страница записи', async () => {
    lookupMock.mockResolvedValue({ status: 'found', data: post });

    const page = await BlogPostPageRoute(props);

    expect(notFoundMock).not.toHaveBeenCalled();
    expect(page.type).toBe(BlogPostPage);
  });

  it('запрашивает запись по slug', async () => {
    lookupMock.mockResolvedValue({ status: 'found', data: post });

    await BlogPostPageRoute(props);

    expect(lookupMock).toHaveBeenCalledWith(
      'http://localhost:3001/api/v1/blog/posts/slug/no-such',
      { next: { revalidate: 60 } }
    );
  });
});

describe('метаданные записи', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('404 бэкенда → заголовок общей страницы 404', async () => {
    lookupMock.mockResolvedValue({ status: 'not-found' });

    await expect(generateBlogPostMetadata(props)).resolves.toEqual({
      title: 'Страница не найдена',
    });
  });

  it('сбой бэкенда → прежний запасной заголовок', async () => {
    lookupMock.mockResolvedValue({ status: 'failed' });

    // Название компании к заголовку добавляет template корневого layout
    await expect(generateBlogPostMetadata(props)).resolves.toEqual({
      title: 'Запись не найдена',
      description: 'Запрашиваемая запись не найдена',
    });
  });

  it('запись есть → title и description записи, OG — статья', async () => {
    lookupMock.mockResolvedValue({ status: 'found', data: post });

    const metadata = await generateBlogPostMetadata(props);

    expect(metadata).toMatchObject({
      title: 'Как выбрать дверь',
      description: 'Анонс записи',
      // В Open Graph template не действует — название компании добавляем сами
      openGraph: {
        title: `Как выбрать дверь | ${SITE_NAME}`,
        type: 'article',
        publishedTime: '2026-01-02T10:00:00.000Z',
      },
    });
  });

  it('SEO-заголовок из админки идёт как есть — без добавления названия компании', async () => {
    lookupMock.mockResolvedValue({
      status: 'found',
      data: { ...post, seoTitle: 'Двери: как выбрать' },
    });

    const metadata = await generateBlogPostMetadata(props);

    expect(metadata).toMatchObject({
      title: { absolute: 'Двери: как выбрать' },
      openGraph: { title: 'Двери: как выбрать' },
    });
  });
});
