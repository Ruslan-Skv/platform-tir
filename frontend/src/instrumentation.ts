/**
 * Хук старта Next.js: на проде сразу прогреваем ISR-страницы, чтобы первый посетитель или робот
 * после деплоя не получил страницу с метаданными по умолчанию. В dev и при сборке ничего не делает.
 *
 * Образ фронтенда собирается без бэкенда, поэтому пререндер страниц с `export const revalidate`
 * получается с запасным содержимым и SEO-метаданными по умолчанию. Без прогрева именно его
 * получил бы первый запрос после каждого деплоя (и только потом запустилась бы перегенерация
 * с настоящими метаданными из админки). Здесь сервер сам делает этот первый запрос.
 */

/** Страницы сайта с `export const revalidate`; новую такую страницу добавьте сюда. */
const ISR_PAGES = ['/windows', '/blinds', '/furniture', '/stretch-ceilings', '/catalog/services'];
/** Даём серверу время начать принимать запросы. */
const WARMUP_DELAY_MS = 5_000;
/** Перегенерация предыдущей страницы идёт в фоне — не заваливаем бэкенд всеми страницами разом. */
const WARMUP_STEP_MS = 1_000;

function warmUpIsrPages(): void {
  const origin = `http://127.0.0.1:${process.env.PORT || 3000}`;
  setTimeout(async () => {
    for (const path of ISR_PAGES) {
      // первый запрос отдаёт пререндер сборки и запускает перегенерацию с данными бэкенда
      const response = await fetch(origin + path).catch(() => null);
      // ответ дочитываем целиком, как обычный клиент: обрыв соединения может отменить перегенерацию
      await response?.text().catch(() => null);
      await new Promise((resolve) => setTimeout(resolve, WARMUP_STEP_MS));
    }
  }, WARMUP_DELAY_MS);
}

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.NODE_ENV === 'production') {
    warmUpIsrPages();
  }
}
