/**
 * User-Agent запросов импортёров каталога. Название компании в коде нет: адрес сайта берётся
 * из SITE_URL, чтобы владелец донора видел, кто читает страницы, и мог связаться.
 */
export function importerUserAgent(): string {
  const site = (process.env.SITE_URL ?? '').trim().replace(/\/+$/, '');
  return site
    ? `Mozilla/5.0 (compatible; CatalogImporter/1.0; +${site})`
    : 'Mozilla/5.0 (compatible; CatalogImporter/1.0)';
}
