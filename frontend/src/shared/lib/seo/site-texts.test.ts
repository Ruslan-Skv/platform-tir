import { fetchCompanyProfile } from '@/shared/api/company';

import { companyMention, fetchSiteTexts, prepositionalCity, siteOriginFromEnv } from './index';

jest.mock('@/shared/api/company', () => ({
  ...jest.requireActual('@/shared/api/company'),
  fetchCompanyProfile: jest.fn(),
}));

const fetchCompanyProfileMock = fetchCompanyProfile as jest.Mock;

const company = (overrides: object = {}) => ({
  name: '  Тестовая компания  ',
  shortName: 'Тест',
  city: 'Мурманск',
  phone: '',
  email: '',
  domain: 'example.ru',
  siteUrl: 'https://example.ru',
  logoUrl: null,
  logoDarkUrl: null,
  icon192Url: null,
  icon512Url: null,
  ...overrides,
});

const ENV_KEYS = ['NEXT_PUBLIC_SITE_URL', 'VERCEL_URL'];

describe('site texts — названия для текстов страниц', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    for (const key of ENV_KEYS) delete process.env[key];
    Object.assign(process.env, originalEnv);
    jest.clearAllMocks();
  });

  describe('prepositionalCity — город в предложном падеже', () => {
    it.each([
      ['Мурманск', 'в Мурманске'],
      ['Владивосток', 'в Владивостоке'],
      ['Москва', 'в Москве'],
      ['Рязань', 'в Рязани'],
      ['Пермь', 'в Перми'],
      ['Ярославль', 'в Ярославле'],
      ['Севастополь', 'в Севастополе'],
      ['Санкт-Петербург', 'в Санкт-Петербурге'],
      ['Венеция', 'в Венеции'],
      ['Чебоксары', 'в Чебоксарах'],
      ['Сочи', 'в Сочи'],
      ['Одинцово', 'в Одинцово'],
      ['  Москва  ', 'в Москве'],
    ])('%s → %s', (city, expected) => {
      expect(prepositionalCity(city)).toBe(expected);
    });

    it('пустой город — пустая строка, чтобы в тексте не было висящего предлога', () => {
      expect(prepositionalCity('')).toBe('');
      expect(prepositionalCity('   ')).toBe('');
    });
  });

  describe('companyMention', () => {
    it('с названием — «компании «Название»», без — просто «компании»', () => {
      expect(companyMention('Тест')).toBe('компании «Тест»');
      expect(companyMention('', 'от')).toBe('от');
      expect(companyMention('Тест', 'от')).toBe('от «Тест»');
    });
  });

  describe('fetchSiteTexts', () => {
    it('берёт название и город из профиля', async () => {
      fetchCompanyProfileMock.mockResolvedValue(company());

      expect(await fetchSiteTexts()).toEqual({
        siteName: 'Тестовая компания',
        inCity: 'в Мурманске',
        ogImage: { url: '/images/og-default.jpg', width: 1200, height: 630 },
      });
    });

    it('без профиля — пустые названия', async () => {
      fetchCompanyProfileMock.mockRejectedValue(new Error('Бэкенд недоступен'));

      expect(await fetchSiteTexts()).toMatchObject({ siteName: '', inCity: '' });
    });

    it('без города в профиле — без географии в тексте', async () => {
      fetchCompanyProfileMock.mockResolvedValue(company({ city: '' }));

      expect(await fetchSiteTexts()).toMatchObject({ siteName: 'Тестовая компания', inCity: '' });
    });

    it('загруженная в профиле карточка — вместо стандартной, без размеров', async () => {
      fetchCompanyProfileMock.mockResolvedValue(company({ ogImageUrl: '/uploads/company/og.png' }));

      expect((await fetchSiteTexts()).ogImage).toEqual({ url: '/uploads/company/og.png' });
    });
  });

  describe('siteOriginFromEnv', () => {
    it('NEXT_PUBLIC_SITE_URL важнее VERCEL_URL, слеш в конце убирается', () => {
      process.env.NEXT_PUBLIC_SITE_URL = 'https://site.ru/';
      process.env.VERCEL_URL = 'preview.vercel.app';
      expect(siteOriginFromEnv()).toBe('https://site.ru');

      delete process.env.NEXT_PUBLIC_SITE_URL;
      expect(siteOriginFromEnv()).toBe('https://preview.vercel.app');
    });

    it('не задан или некорректен — пустая строка (ссылки останутся относительными)', () => {
      process.env.NEXT_PUBLIC_SITE_URL = 'не адрес';
      expect(siteOriginFromEnv()).toBe('');

      delete process.env.NEXT_PUBLIC_SITE_URL;
      expect(siteOriginFromEnv()).toBe('');
    });
  });
});
