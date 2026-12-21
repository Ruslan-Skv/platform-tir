import { PG_DUMP_ARGS, buildDumpFileName, buildPgDumpEnv } from './pg-dump.config';

/**
 * Строка соединения с базой: в пароле «@» (в URL он кодируется как %40).
 * Собирается по частям: литерал с закодированным паролем secretlint принимает за настоящий секрет.
 */
function databaseUrl(): string {
  const url = new URL('postgresql://postgres:5432/platform_tir');
  url.username = 'platform_user';
  url.password = 'p@ss';
  url.search = 'schema=public&connection_limit=5&sslmode=require';
  return url.toString();
}

describe('pg-dump config', () => {
  describe('buildPgDumpEnv', () => {
    afterEach(() => {
      delete process.env.PGSERVICE;
    });

    it('раскладывает строку соединения в переменные libpq', () => {
      const env = buildPgDumpEnv(databaseUrl());
      expect(env).toMatchObject({
        PGHOST: 'postgres',
        PGPORT: '5432',
        PGUSER: 'platform_user',
        PGPASSWORD: 'p@ss',
        PGDATABASE: 'platform_tir',
      });
    });

    it('убирает параметры Prisma и оставляет параметры libpq', () => {
      const env = buildPgDumpEnv(databaseUrl());
      expect(env.PGSCHEMA).toBeUndefined();
      expect(env.PGCONNECTION_LIMIT).toBeUndefined();
      expect(env.PGSSLMODE).toBe('require');
    });

    it('пароль не попадает в аргументы запуска pg_dump', () => {
      const env = buildPgDumpEnv(databaseUrl());
      expect(PG_DUMP_ARGS.join(' ')).not.toContain('p@ss');
      expect(env.PGPASSWORD).toBe('p@ss');
    });

    it('чужие PG*-переменные окружения не влияют на дамп, остальные наследуются', () => {
      process.env.PGSERVICE = 'some-other-db';
      const env = buildPgDumpEnv(databaseUrl());
      expect(env.PGSERVICE).toBeUndefined();
      expect(env.PATH).toBe(process.env.PATH);
    });

    it('сообщения и завершающая строка дампа — по-английски, кодировка — UTF-8', () => {
      const env = buildPgDumpEnv(databaseUrl());
      expect(env.LC_ALL).toBe('C');
      expect(env.PGCLIENTENCODING).toBe('UTF8');
    });
  });

  describe('buildDumpFileName', () => {
    it('имя файла: база, дата и время по Москве', () => {
      expect(buildDumpFileName(databaseUrl(), new Date('2026-12-21T12:30:00Z'))).toBe(
        'platform_tir_2026-12-21_15-30.sql',
      );
    });

    it('время 00 часов не превращается в 24', () => {
      expect(buildDumpFileName(databaseUrl(), new Date('2026-12-21T21:05:00Z'))).toBe(
        'platform_tir_2026-12-22_00-05.sql',
      );
    });

    it('символы, недопустимые в имени файла, заменяются', () => {
      expect(
        buildDumpFileName(
          'postgresql://u:p@postgres:5432/my%20base.sql',
          new Date('2026-12-21T12:30:00Z'),
        ),
      ).toBe('my_20base_sql_2026-12-21_15-30.sql');
    });
  });
});
