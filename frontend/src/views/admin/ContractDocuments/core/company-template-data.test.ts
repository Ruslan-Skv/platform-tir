import type { CompanyProfile } from '@/shared/types/company-profile';

import {
  getCompanyTemplateData,
  setCompanyTemplateData,
  toCompanyTemplateData,
} from './company-template-data';

const company = (overrides: Partial<CompanyProfile> = {}): CompanyProfile => ({
  name: '  Территория интерьерных решений  ',
  shortName: 'ТИР',
  city: ' Мурманск ',
  phone: '+7 900 000-00-00',
  email: ' mail@example.ru ',
  domain: 'example.ru',
  siteUrl: 'https://example.ru/',
  logoUrl: null,
  logoDarkUrl: null,
  brandPreset: '',
  icon192Url: null,
  icon512Url: null,
  faviconUrl: null,
  ogImageUrl: null,
  yandexMetrikaCounterId: null,
  ...overrides,
});

describe('company-template-data — плейсхолдеры {{company.*}}', () => {
  afterEach(() => {
    setCompanyTemplateData(null);
  });

  it('профиль → данные для шаблонов: пробелы обрезаны, город склонён, ссылка на политику собрана', () => {
    expect(toCompanyTemplateData(company())).toEqual({
      name: 'Территория интерьерных решений',
      shortName: 'ТИР',
      domain: 'example.ru',
      siteUrl: 'https://example.ru',
      email: 'mail@example.ru',
      phone: '+7 900 000-00-00',
      city: 'Мурманск',
      inCity: 'в Мурманске',
      privacyPolicyUrl: 'https://example.ru/auth/privacy-policy',
    });
  });

  it('без сайта ссылка на политику не собирается с пустым адресом', () => {
    expect(toCompanyTemplateData(company({ siteUrl: '', domain: '' })).privacyPolicyUrl).toBe('');
  });

  it('до синхронизации с профилем данные пустые, после — из профиля', () => {
    expect(getCompanyTemplateData().name).toBe('');

    setCompanyTemplateData(toCompanyTemplateData(company()));

    expect(getCompanyTemplateData().name).toBe('Территория интерьерных решений');
  });
});
