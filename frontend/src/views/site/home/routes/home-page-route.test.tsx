import { fetchSiteSeo } from '@/shared/api/site-seo';
import { serverFetch } from '@/shared/lib/fetch-with-timeout';
import { normalizeHomeSectionsVisibility } from '@/shared/lib/home-sections-visibility';
import { HomePage } from '@/widgets/home';

import HomePageRoute, { HOME_SEO_FALLBACK, generateHomePageMetadata } from './home-page-route';

jest.mock('@/shared/api/site-seo', () => ({ fetchSiteSeo: jest.fn() }));
jest.mock('@/shared/lib/fetch-with-timeout', () => ({ serverFetch: jest.fn() }));
jest.mock('@/widgets/home', () => ({ HomePage: () => null }));

const fetchSiteSeoMock = fetchSiteSeo as jest.Mock;
const serverFetchMock = serverFetch as jest.Mock;

const ok = (data: unknown) => ({ ok: true, json: async () => data });

describe('главная страница', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('передаёт данные hero и видимость секций в HomePage', async () => {
    serverFetchMock.mockImplementation(async (url: string) =>
      ok(url.endsWith('/home/hero') ? { title: 'Заголовок hero' } : {})
    );

    const page = await HomePageRoute();

    expect(page.type).toBe(HomePage);
    expect(page.props).toEqual({
      initialHeroData: { title: 'Заголовок hero' },
      initialSectionsVisibility: normalizeHomeSectionsVisibility({}),
    });
  });

  it('когда бэкенд недоступен — без hero, видимость секций по умолчанию', async () => {
    serverFetchMock.mockRejectedValue(new Error('Бэкенд недоступен'));

    const page = await HomePageRoute();

    expect(page.type).toBe(HomePage);
    expect(page.props).toEqual({ initialHeroData: null, initialSectionsVisibility: undefined });
  });

  it('запрашивает hero и секции без кэша', async () => {
    serverFetchMock.mockResolvedValue(ok({}));

    await HomePageRoute();

    expect(serverFetchMock).toHaveBeenCalledWith('http://localhost:3001/api/v1/home/hero', {
      cache: 'no-store',
    });
    expect(serverFetchMock).toHaveBeenCalledWith('http://localhost:3001/api/v1/home/sections', {
      cache: 'no-store',
    });
  });
});

describe('метаданные главной страницы', () => {
  const ADMIN_SEO = {
    metaTitle: 'Мебель, ремонт, потолки, двери, жалюзи в Мурманске',
    metaDescription: 'Описание главной страницы из админки',
  };

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('берёт заголовок и описание из настройки админки', async () => {
    fetchSiteSeoMock.mockResolvedValue(ADMIN_SEO);

    const metadata = await generateHomePageMetadata();

    expect(metadata.title).toBe(ADMIN_SEO.metaTitle);
    expect(metadata.description).toBe(ADMIN_SEO.metaDescription);
  });

  it('openGraph задан целиком: страница заменяет им openGraph корневого layout', async () => {
    fetchSiteSeoMock.mockResolvedValue(ADMIN_SEO);

    const metadata = await generateHomePageMetadata();

    expect(metadata.openGraph).toEqual({
      title: ADMIN_SEO.metaTitle,
      description: 'Двери · Окна · Потолки · Жалюзи · Мебель · Ремонт — продажа и монтаж под ключ',
      url: '/',
      siteName: 'Территория интерьерных решений',
      locale: 'ru_RU',
      type: 'website',
      images: [
        {
          url: '/images/og-default.jpg',
          width: 1200,
          height: 630,
          alt: 'Территория интерьерных решений — 601270.ru',
        },
      ],
    });
  });

  it('когда бэкенд недоступен — значения по умолчанию, как были зашиты в layout', async () => {
    fetchSiteSeoMock.mockResolvedValue(null);

    const metadata = await generateHomePageMetadata();

    expect(metadata.title).toBe(HOME_SEO_FALLBACK.metaTitle);
    expect(metadata.description).toBe(HOME_SEO_FALLBACK.metaDescription);
    expect(metadata.openGraph?.title).toBe(HOME_SEO_FALLBACK.metaTitle);
  });
});
