import { existsSync, promises as fs, readdirSync } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { gzipSync } from 'zlib';

import { ConflictException, NotFoundException } from '@nestjs/common';

import { BackupOperationLock } from './backup-operation.lock';
import { DatabaseRestoreService, RestoreError, RestoreProgress } from './database-restore.service';
import { PgTool, PgToolResult, RunPgToolOptions, runPgTool } from './pg-tools';

jest.mock('./pg-tools', () => ({ ...jest.requireActual('./pg-tools'), runPgTool: jest.fn() }));

const DATABASE_URL = 'postgresql://platform_user:secret@postgres:5432/platform_tir';
const actor = { id: 'user-sa', email: 'sa@example.com' };
const uploadId = 'upload-1';
const TEMP_PATTERN = /platform_tir_restore_\d{8}_\d{6}/;

/** Миграция, которой нет в коде: так выглядит копия, сделанная более новой версией приложения. */
const NEWER_MIGRATION = '29990101000000_from_newer_code';

const DATABASE_PARAMS = {
  encoding: 'UTF8',
  collate: 'C',
  ctype: 'C',
  provider: 'c',
  icuLocale: null,
  owner: 'platform_user',
};

/** Миграции текущего кода — тот же каталог, что читает сервис. */
function readLocalMigrations(): string[] {
  try {
    const dir = path.join(process.cwd(), 'prisma', 'migrations');
    return readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .filter((entry) => existsSync(path.join(dir, entry.name, 'migration.sql')))
      .map((entry) => entry.name);
  } catch {
    return [];
  }
}

const localMigrations = readLocalMigrations();

type Step = 'params' | 'create' | 'load' | 'migrations' | 'dropLive' | 'rename' | 'dropTemp';

interface PgCall {
  tool: PgTool;
  args: string[];
  options: RunPgToolOptions;
  /** Что утилита прочитала из stdin. */
  input: string;
}

const OK: PgToolResult = { code: 0, stdout: '', stderr: '' };

/** Ответы утилит по умолчанию: всё получается, в копии первая миграция кода и одна «из будущего». */
const DEFAULT_SCRIPT: Record<Step, (call: PgCall) => PgToolResult> = {
  params: () => ({ code: 0, stdout: `${JSON.stringify(DATABASE_PARAMS)}\n`, stderr: '' }),
  migrations: () => ({
    code: 0,
    stdout: `${localMigrations[0] ?? ''}\n${NEWER_MIGRATION}\n`,
    stderr: '',
  }),
  create: () => OK,
  load: () => OK,
  dropLive: () => OK,
  rename: () => OK,
  dropTemp: () => OK,
};

function stepOf(call: PgCall): Step {
  const sql = call.args.join(' ');
  if (sql.includes('row_to_json')) return 'params';
  if (sql.includes('CREATE DATABASE')) return 'create';
  if (call.tool === 'pg_restore' || sql.includes('--single-transaction')) return 'load';
  if (sql.includes('SELECT migration_name')) return 'migrations';
  if (sql.includes('DROP DATABASE IF EXISTS')) return 'dropTemp';
  if (sql.includes('DROP DATABASE')) return 'dropLive';
  return 'rename';
}

/** Двойник утилит PostgreSQL: отвечает по сценарию и запоминает вызовы. */
function mockPg(script: Partial<Record<Step, (call: PgCall) => PgToolResult>> = {}): PgCall[] {
  const calls: PgCall[] = [];
  (runPgTool as jest.Mock).mockImplementation(
    async (_databaseUrl: string, tool: PgTool, args: string[], options: RunPgToolOptions) => {
      const parts: Buffer[] = [];
      // дамп читается так же, как его читала бы утилита
      for await (const part of options.input ?? []) parts.push(part as Buffer);
      const call: PgCall = { tool, args, options, input: Buffer.concat(parts).toString('utf8') };
      calls.push(call);
      return { ...DEFAULT_SCRIPT, ...script }[stepOf(call)](call);
    },
  );
  return calls;
}

const stepsOf = (calls: PgCall[]) => calls.map(stepOf);

/** Имя временной базы из команды её создания. */
function temporaryDatabase(calls: PgCall[]): string {
  const create = calls.find((call) => stepOf(call) === 'create');
  return TEMP_PATTERN.exec(create?.args.at(-1) ?? '')?.[0] ?? '';
}

describe('DatabaseRestoreService', () => {
  let service: DatabaseRestoreService;
  let lock: BackupOperationLock;
  let config: { getOrThrow: jest.Mock; get: jest.Mock };
  let uploads: { takeFile: jest.Mock; remove: jest.Mock };
  let prisma: { $queryRaw: jest.Mock };
  let report: jest.Mock<void, [RestoreProgress]>;
  let dir: string;
  let filePath: string;

  const writeDump = (content: string) => fs.writeFile(filePath, content);

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tir-restore-spec-'));
    filePath = path.join(dir, 'dump.sql');
    await writeDump('-- PostgreSQL database dump\nSELECT 1;\n');
    lock = new BackupOperationLock();
    config = {
      getOrThrow: jest.fn().mockReturnValue(DATABASE_URL),
      get: jest.fn().mockReturnValue(undefined),
    };
    uploads = {
      takeFile: jest
        .fn()
        .mockReturnValue({ fileName: 'platform_tir.sql', filePath, format: 'plain' }),
      remove: jest.fn(),
    };
    prisma = { $queryRaw: jest.fn().mockResolvedValue(1) };
    report = jest.fn();
    service = new DatabaseRestoreService(config as never, uploads as never, lock, prisma as never);
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('дамп загружается во временную базу, и лишь затем рабочая заменяется', async () => {
    const content =
      '-- PostgreSQL database dump\nCREATE TABLE public.a (id integer);\n' +
      '-- PostgreSQL database dump complete\n';
    await writeDump(content);
    const calls = mockPg();

    const result = await service.restore(uploadId, actor, report);

    expect(stepsOf(calls)).toEqual([
      'params',
      'create',
      'load',
      'migrations',
      'dropLive',
      'rename',
    ]);
    const temporary = temporaryDatabase(calls);
    expect(calls[1].options.database).toBe('postgres');
    expect(calls[1].args.at(-1)).toBe(
      `CREATE DATABASE "${temporary}" TEMPLATE template0 OWNER "platform_user" ` +
        "ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C'",
    );
    expect(calls[2]).toMatchObject({
      tool: 'psql',
      args: ['-X', '-q', '--single-transaction', '-v', 'ON_ERROR_STOP=1'],
      options: { database: temporary, timeoutMs: 2 * 60 * 60 * 1000 },
      input: content,
    });
    expect(calls[3].options.database).toBe(temporary);
    expect(calls[4].args.at(-1)).toBe('DROP DATABASE "platform_tir" WITH (FORCE)');
    expect(calls[5].args.at(-1)).toBe(`ALTER DATABASE "${temporary}" RENAME TO "platform_tir"`);

    expect(report.mock.calls.map(([progress]) => progress.stage)).toEqual([
      'preparing',
      'restoring',
      'switching',
    ]);
    // соединения приложения сброшены при замене — каждое прогрето
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
    expect(uploads.remove).toHaveBeenCalledWith(uploadId);
    expect(lock.tryAcquire('restore')).toBe(true);

    expect(result).toMatchObject({
      stage: 'done',
      message: 'База восстановлена',
      fileName: 'platform_tir.sql',
      format: 'plain',
      durationMs: expect.any(Number),
    });
    expect(service.getJob()).toMatchObject({
      status: 'done',
      actorEmail: 'sa@example.com',
      finishedAt: expect.any(String),
      result,
    });
  });

  it('подсказывает, какие миграции кода не применены к копии и каких код не знает', async () => {
    const calls = mockPg();
    const result = await service.restore(uploadId, actor, report);
    void calls;

    expect(result.migrations).toEqual(
      localMigrations.length > 0
        ? { missingInDatabase: localMigrations.slice(1), unknownToApp: [NEWER_MIGRATION] }
        : null,
    );
  });

  it('в копии нет таблицы миграций (чужая база) — восстановление проходит без подсказки', async () => {
    mockPg({ migrations: () => ({ code: 1, stdout: '', stderr: 'relation does not exist' }) });

    const result = await service.restore(uploadId, actor, report);

    expect(result.migrations).toBeNull();
    expect(result.stage).toBe('done');
  });

  it('временная база повторяет параметры рабочей: ICU-локаль, владелец', async () => {
    const calls = mockPg({
      params: () => ({
        code: 0,
        stdout: `${JSON.stringify({
          encoding: 'UTF8',
          collate: 'C',
          ctype: 'C',
          provider: 'i',
          icuLocale: 'ru-RU',
          owner: 'app_owner',
        })}\n`,
        stderr: '',
      }),
    });

    await service.restore(uploadId, actor, report);

    expect(calls[1].args.at(-1)).toBe(
      `CREATE DATABASE "${temporaryDatabase(calls)}" TEMPLATE template0 OWNER "app_owner" ` +
        "ENCODING 'UTF8' LOCALE_PROVIDER 'i' ICU_LOCALE 'ru-RU'",
    );
  });

  it('параметры рабочей базы не прочитались — временная создаётся с настройками по умолчанию', async () => {
    const calls = mockPg({ params: () => ({ code: 1, stdout: '', stderr: 'connection lost' }) });

    await service.restore(uploadId, actor, report);

    expect(calls[1].args.at(-1)).toBe(
      `CREATE DATABASE "${temporaryDatabase(calls)}" TEMPLATE template0`,
    );
  });

  it('дамп в gzip читается на лету, без распакованного файла на диске', async () => {
    const content =
      '-- PostgreSQL database dump\nCREATE TABLE public.gzip_test (id integer);\n' +
      '-- PostgreSQL database dump complete\n';
    await fs.writeFile(filePath, gzipSync(content));
    uploads.takeFile.mockReturnValue({ fileName: 'platform_tir.sql.gz', filePath, format: 'gzip' });
    const calls = mockPg();

    const result = await service.restore(uploadId, actor, report);

    expect(calls[2].input).toBe(content);
    expect(result).toMatchObject({
      stage: 'done',
      format: 'gzip',
      fileName: 'platform_tir.sql.gz',
    });
  });

  it('архив pg_dump восстанавливается pg_restore одной транзакцией', async () => {
    uploads.takeFile.mockReturnValue({ fileName: 'platform_tir.dump', filePath, format: 'custom' });
    const calls = mockPg();

    const result = await service.restore(uploadId, actor, report);

    expect(stepsOf(calls)).toEqual([
      'params',
      'create',
      'load',
      'migrations',
      'dropLive',
      'rename',
    ]);
    expect(calls[2]).toMatchObject({
      tool: 'pg_restore',
      args: ['--single-transaction', '--dbname', temporaryDatabase(calls), filePath],
      input: '',
    });
    expect(result.format).toBe('custom');
  });

  it('утилиты берутся из PATH, а если заданы пути (PG_PSQL_BIN, PG_RESTORE_BIN) — по ним', async () => {
    config.get.mockImplementation((key: string) =>
      key === 'PG_PSQL_BIN'
        ? '/opt/pg16/bin/psql.exe'
        : key === 'PG_RESTORE_BIN'
          ? '/opt/pg16/bin/pg_restore.exe'
          : undefined,
    );
    uploads.takeFile.mockReturnValue({ fileName: 'platform_tir.dump', filePath, format: 'custom' });
    await fs.writeFile(filePath, Buffer.from('PGDMP archive'));
    const calls = mockPg();

    await service.restore(uploadId, actor, report);

    expect(calls.map((call) => [call.tool, call.options.bin])).toEqual([
      ['psql', '/opt/pg16/bin/psql.exe'],
      ['psql', '/opt/pg16/bin/psql.exe'],
      ['pg_restore', '/opt/pg16/bin/pg_restore.exe'],
      ['psql', '/opt/pg16/bin/psql.exe'],
      ['psql', '/opt/pg16/bin/psql.exe'],
      ['psql', '/opt/pg16/bin/psql.exe'],
    ]);
  });

  it('ошибка в дампе — рабочая база не тронута, временная удалена', async () => {
    const calls = mockPg({
      load: () => ({ code: 3, stdout: '', stderr: 'ERROR:  syntax error at or near "CREATE"' }),
    });

    const failure = await service.restore(uploadId, actor, report).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(RestoreError);
    expect(failure).toMatchObject({
      message: 'Дамп не восстановился во временную базу',
      detail: 'ERROR:  syntax error at or near "CREATE"',
      databaseReplaced: false,
    });
    expect(stepsOf(calls)).not.toContain('dropLive');
    expect(stepsOf(calls)).not.toContain('rename');
    expect(calls.at(-1)?.args.at(-1)).toBe(
      `DROP DATABASE IF EXISTS "${temporaryDatabase(calls)}" WITH (FORCE)`,
    );
    // файл остаётся на сервере: исправив проблему, восстановление можно повторить
    expect(uploads.remove).not.toHaveBeenCalled();
    expect(service.getJob()).toMatchObject({
      status: 'failed',
      error: { message: 'Дамп не восстановился во временную базу', databaseReplaced: false },
    });
    expect(lock.tryAcquire('dump')).toBe(true);
  });

  it('в копии объекты другой роли — понятная причина, рабочая база не тронута', async () => {
    const calls = mockPg({
      load: () => ({
        code: 1,
        stdout: '',
        stderr:
          'pg_restore: error: could not execute query: ERROR:  must be member of role "postgres"',
      }),
    });

    const failure = await service.restore(uploadId, actor, report).catch((error: unknown) => error);

    expect(failure).toMatchObject({
      message: expect.stringContaining('Не хватает прав: в копии есть объекты'),
      databaseReplaced: false,
    });
    expect(stepsOf(calls)).not.toContain('dropLive');
  });

  it('рабочую базу не удалось освободить — она остаётся на месте, попытки повторяются', async () => {
    // пауза между попытками в тесте не нужна
    const noPause = ((callback: () => void) => {
      callback();
    }) as unknown as typeof setTimeout;
    const timer = jest.spyOn(global, 'setTimeout').mockImplementation(noPause);
    const attempts: number[] = [];
    const calls = mockPg({
      dropLive: () => {
        attempts.push(attempts.length);
        return {
          code: 1,
          stdout: '',
          stderr: 'database "platform_tir" is being accessed by other users',
        };
      },
    });

    const failure = await service
      .restore(uploadId, actor, report)
      .catch((error: unknown) => error)
      .finally(() => timer.mockRestore());

    expect(attempts).toHaveLength(6);
    expect(failure).toMatchObject({
      message:
        'Не удалось освободить рабочую базу — к ней идут постоянные соединения. Повторите через пару минут',
      detail: 'database "platform_tir" is being accessed by other users',
      databaseReplaced: false,
    });
    expect(stepsOf(calls)).not.toContain('rename');
    expect(stepOf(calls.at(-1)!)).toBe('dropTemp');
  });

  it('сбой после удаления рабочей базы — честно сообщает, где остались данные', async () => {
    const calls = mockPg({ rename: () => ({ code: 1, stdout: '', stderr: 'disk I/O error' }) });

    const failure = await service.restore(uploadId, actor, report).catch((error: unknown) => error);

    const temporary = temporaryDatabase(calls);
    expect(failure).toMatchObject({
      message: `Рабочая база удалена, но переименовать восстановленную не удалось. Данные — в базе ${temporary}`,
      databaseReplaced: true,
    });
    // восстановленную базу удалять нельзя — в ней единственная копия данных
    expect(stepsOf(calls)).not.toContain('dropTemp');
    expect(service.getJob()).toMatchObject({
      status: 'failed',
      error: { databaseReplaced: true },
    });
  });

  it('первое обращение к базе после замены ожидаемо падает — на результат не влияет', async () => {
    mockPg();
    prisma.$queryRaw
      .mockRejectedValueOnce(new Error('terminating connection due to administrator command'))
      .mockResolvedValueOnce(1);

    const result = await service.restore(uploadId, actor, report);

    expect(result.stage).toBe('done');
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
  });

  it('до начала ответа проверяются и готовность файла, и занятость базы', () => {
    expect(() => service.assertUploadReady(uploadId)).not.toThrow();
    expect(uploads.takeFile).toHaveBeenCalledWith(uploadId);

    lock.acquireOrThrow('dump');
    expect(() => service.assertUploadReady(uploadId)).toThrow(ConflictException);
    expect(() => service.assertUploadReady(uploadId)).toThrow('Копия базы уже создаётся');

    lock.release('dump');
    uploads.takeFile.mockImplementation(() => {
      throw new NotFoundException('Загрузка не найдена или устарела — выберите файл заново');
    });
    expect(() => service.assertUploadReady(uploadId)).toThrow(NotFoundException);
  });

  it('пока идёт дамп, восстановление не запускается', async () => {
    const calls = mockPg();
    lock.acquireOrThrow('dump');

    await expect(service.restore(uploadId, actor, report)).rejects.toBeInstanceOf(
      ConflictException,
    );

    expect(calls).toEqual([]);
    expect(service.getJob()).toBeNull();
  });
});
