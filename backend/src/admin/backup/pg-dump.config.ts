/**
 * Параметры запуска pg_dump для скачивания копии базы из админки.
 * Дамп — в том же формате, что у scripts/backup.sh (plain SQL): восстанавливается scripts/restore-backup.sh.
 */

/** Параметры строки соединения, понятные только Prisma — libpq (pg_dump) отвергнет их как неизвестные. */
const PRISMA_ONLY_QUERY_PARAMS = [
  'schema',
  'connection_limit',
  'pool_timeout',
  'pgbouncer',
  'socket_timeout',
  'socket',
  'adapter',
  'sslidentity',
  'sslacceptUnauthorized',
];

/** -Fp (plain SQL) — как в scripts/backup.sh; --lock-wait-timeout — не ждать вечно таблицу, занятую миграцией. */
export const PG_DUMP_ARGS = ['--format=plain', '--lock-wait-timeout=30s', '--no-password'];

/**
 * Окружение pg_dump: параметры соединения — стандартными переменными libpq (PGHOST, PGUSER, …).
 * Строку приходится раскладывать: libpq не понимает параметры Prisma, а URI из PGDATABASE не разворачивает.
 * Пароль передаётся окружением, а не аргументом — не виден в ps.
 */
export function buildPgDumpEnv(databaseUrl: string): NodeJS.ProcessEnv {
  const url = new URL(databaseUrl);
  const decode = (value: string) => decodeURIComponent(value);

  // Чужие PG*-переменные не должны влиять на дамп: он читает ту же базу, что и приложение
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith('PG')),
  );

  const params: Record<string, string> = {
    host: decode(url.hostname).replace(/^\[|\]$/g, ''),
    port: url.port,
    user: decode(url.username),
    password: decode(url.password),
    // имя базы — в PGDATABASE, а не в PGDBNAME: у этой переменной libpq особое название
    database: decode(url.pathname.slice(1)),
  };
  for (const [key, value] of url.searchParams) {
    if (!PRISMA_ONLY_QUERY_PARAMS.includes(key)) {
      params[key] = value;
    }
  }

  for (const [key, value] of Object.entries(params)) {
    if (value) {
      env[`PG${key.toUpperCase()}`] = value;
    }
  }

  return {
    ...env,
    // Сообщения и завершающая строка дампа — по-английски: по ней проверяется, что дамп не оборван
    LC_ALL: 'C',
    PGCLIENTENCODING: 'UTF8',
  };
}

/** Имя файла: <база>_ГГГГ-ММ-ДД_ЧЧ-мм.sql (московское время). */
export function buildDumpFileName(databaseUrl: string, now: Date = new Date()): string {
  const databaseName = new URL(databaseUrl).pathname.split('/').filter(Boolean).pop();
  const database = (databaseName ?? 'database').replace(/[^A-Za-z0-9_-]+/g, '_');
  const [date, time] = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Moscow',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
    .format(now)
    .split(' ');
  return `${database}_${date}_${time.replace(':', '-')}.sql`;
}
