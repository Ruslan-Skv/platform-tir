import { fetchCompanyProfile } from '@/shared/api/company';
import { fetchSiteSeo } from '@/shared/api/site-seo';
import { serverFetch } from '@/shared/lib/fetch-with-timeout';
import { normalizeHomeSectionsVisibility } from '@/shared/lib/home-sections-visibility';
import { HomePage } from '@/widgets/home';

import HomePageRoute, { generateHomePageMetadata } from './home-page-route';

jest.mock('@/shared/api/company', () => ({
  ...jest.requireActual('@/shared/api/company'),
  fetchCompanyProfile: jest.fn(),
}));
jest.mock('@/shared/api/site-seo', () => ({ fetchSiteSeo: jest.fn() }));
jest.mock('@/shared/lib/fetch-with-timeout', () => ({ serverFetch: jest.fn() }));
jest.mock('@/widgets/home', () => ({ HomePage: () => null }));

const fetchCompanyProfileMock = fetchCompanyProfile as jest.Mock;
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
  const COMPANY = {
    name: 'Тестовая компания',
    shortName: 'Тест',
    city: 'Тестовск',
    phone: '',
    email: '',
    domain: 'example.ru',
    siteUrl: 'https://example.ru',
    logoUrl: null,
    logoDarkUrl: null,
    icon192Url: null,
    icon512Url: null,
  };

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('берёт заголовок и описание из настройки админки — заголовок целиком, без суффикса', async () => {
    fetchSiteSeoMock.mockResolvedValue(ADMIN_SEO);
    fetchCompanyProfileMock.mockResolvedValue(COMPANY);

    const metadata = await generateHomePageMetadata();

    expect(metadata.title).toEqual({ absolute: ADMIN_SEO.metaTitle });
    expect(metadata.description).toBe(ADMIN_SEO.metaDescription);
  });

  it('openGraph задан целиком: страница заменяет им openGraph корневого layout', async () => {
    fetchSiteSeoMock.mockResolvedValue(ADMIN_SEO);
    fetchCompanyProfileMock.mockResolvedValue(COMPANY);

    const metadata = await generateHomePageMetadata();

    expect(metadata.openGraph).toEqual({
      title: ADMIN_SEO.metaTitle,
      description: ADMIN_SEO.metaDescription,
      url: '/',
      siteName: 'Тестовая компания',
      locale: 'ru_RU',
      type: 'website',
      images: [
        {
          url: '/images/og-default.jpg',
          width: 1200,
          height: 630,
          alt: ADMIN_SEO.metaTitle,
        },
      ],
    });
  });

  it('SEO не заполнено — названием становится название компании из профиля', async () => {
    fetchSiteSeoMock.mockResolvedValue(null);
    fetchCompanyProfileMock.mockResolvedValue(COMPANY);

    const metadata = await generateHomePageMetadata();

    expect(metadata.title).toEqual({ absolute: 'Тестовая компания' });
    expect(metadata.openGraph?.siteName).toBe('Тестовая компания');
  });

  it('когда бэкенд недоступен — запасной заголовок и описание, как в корневом layout', async () => {
    fetchSiteSeoMock.mockResolvedValue(null);
    fetchCompanyProfileMock.mockResolvedValue(null);

    const metadata = await generateHomePageMetadata();

    expect(metadata.title).toEqual({ absolute: 'Сайт' });
    expect(metadata.description).toBe('Платформа для дизайна интерьеров и покупки товаров');
    expect(metadata.openGraph?.title).toBe('Сайт');
  });
});
