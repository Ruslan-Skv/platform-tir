import { buildSeoFields } from './maxidoors-scrape';
import { importerUserAgent } from './importer-user-agent';

describe('importerUserAgent', () => {
  const original = process.env.SITE_URL;

  afterEach(() => {
    if (original === undefined) delete process.env.SITE_URL;
    else process.env.SITE_URL = original;
  });

  it('название компании не вшито: адрес сайта берётся из SITE_URL без слеша в конце', () => {
    process.env.SITE_URL = 'https://example.ru/';

    expect(importerUserAgent()).toBe(
      'Mozilla/5.0 (compatible; CatalogImporter/1.0; +https://example.ru)',
    );
  });

  it('без SITE_URL — просто идентификатор импортёра', () => {
    delete process.env.SITE_URL;

    expect(importerUserAgent()).toBe('Mozilla/5.0 (compatible; CatalogImporter/1.0)');
  });
});

describe('buildSeoFields — SEO импортированного товара', () => {
  it('с названием компании: в заголовке и описании, длины ограничены', () => {
    const seo = buildSeoFields('Ручка', 'Фурнитура', ['медный'], 'Тестовая компания');

    expect(seo.seoTitle).toBe('Ручка - Фурнитура | Тестовая компания');
    expect(seo.seoDescription).toBe(
      'Купить Ручка в категории Фурнитура. Гарантия качества. Тестовая компания',
    );
    expect(seo.seoKeywords).toEqual(['Ручка', 'Фурнитура', 'медный', 'фурнитура', 'Максидорс']);
  });

  it('без названия компании SEO только о товаре; без категории — без «в категории»', () => {
    const seo = buildSeoFields('Ручка', '');

    expect(seo.seoTitle).toBe('Ручка');
    expect(seo.seoDescription).toBe('Купить Ручка. Гарантия качества.');
  });

  it('длинные значения обрезаются до 70 и 160 символов', () => {
    const name = 'Очень длинное название товара '.repeat(10);

    const seo = buildSeoFields(name, 'Категория', [], 'Компания');

    expect(seo.seoTitle).toHaveLength(70);
    expect(seo.seoDescription).toHaveLength(160);
  });
});
