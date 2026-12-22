import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createReadStream } from 'fs';
import { existsSync, promises as fs } from 'fs';
import * as path from 'path';
import { PrismaService } from '../../database/prisma.service';
import { BackupOperationLock } from './backup-operation.lock';
import {
  databaseNameFromUrl,
  quoteIdent,
  quoteLiteral,
  runPgTool,
  type PgTool,
  type PgToolResult,
  type RunPgToolOptions,
} from './pg-tools';
import { gunzipStream } from './restore/gzip-stream';
import {
  MAINTENANCE_DATABASE,
  RESTORE_TIMEOUT_MS,
  RestoreFileFormat,
} from './restore/restore.constants';
import { RestoreUploadFile, RestoreUploadsService } from './restore/restore-uploads.service';

export type RestoreStage = 'preparing' | 'restoring' | 'switching' | 'done';

export interface RestoreProgress {
  stage: RestoreStage;
  message: string;
}

export interface RestoreMigrations {
  /** Миграции кода, которых нет в восстановленной базе. */
  missingInDatabase: string[];
  /** Миграции в восстановленной базе, которых нет в коде, — копия новее приложения. */
  unknownToApp: string[];
}

export interface RestoreResult extends RestoreProgress {
  fileName: string;
  format: RestoreFileFormat;
  durationMs: number;
  migrations: RestoreMigrations | null;
}

export interface RestoreFailure {
  message: string;
  /** Техническая причина — для журнала и подсказки. */
  detail: string;
  /** Рабочая база уже заменена (сбой после удаления старой). */
  databaseReplaced: boolean;
}

export class RestoreError extends Error {
  constructor(
    message: string,
    readonly detail: string,
    readonly databaseReplaced: boolean,
  ) {
    super(message);
    this.name = 'RestoreError';
  }
}

/** Последнее (или текущее) восстановление: клиент дочитывает результат, если поток оборвался. */
export interface RestoreJobRecord {
  status: 'running' | 'done' | 'failed';
  startedAt: string;
  finishedAt: string | null;
  actorEmail: string;
  result: RestoreResult | null;
  error: RestoreFailure | null;
}

interface DatabaseParams {
  encoding: string;
  collate: string;
  ctype: string;
  /** 'c' — библиотека C, 'i' — ICU. */
  provider: string;
  icuLocale: string;
  owner: string;
}

const PSQL_BASIC = ['-X', '-v', 'ON_ERROR_STOP=1'];
const TOOL_TIMEOUT_MS = 60_000;

/** Попытки удалить рабочую базу перед заменой и пауза между ними. */
const DROP_ATTEMPTS = 6;
const DROP_RETRY_DELAY_MS = 2000;

/** Пути к утилитам для локальной разработки, где их нет в PATH (аналог PG_DUMP_BIN). */
const TOOL_BIN_ENV: Record<PgTool, string> = {
  psql: 'PG_PSQL_BIN',
  pg_restore: 'PG_RESTORE_BIN',
};

/**
 * Восстановление базы из загруженного дампа — только для суперадмина.
 *
 * Дамп сначала загружается во временную базу, и лишь затем рабочая заменяется:
 * пока файл читается, сайт работает как прежде, а испорченный или чужой дамп
 * оставляет рабочую базу нетронутой. Недоступность сайта — только на время замены (доли секунды).
 */
@Injectable()
export class DatabaseRestoreService {
  private readonly logger = new Logger(DatabaseRestoreService.name);
  private job: RestoreJobRecord | null = null;

  constructor(
    private readonly configService: ConfigService,
    private readonly uploads: RestoreUploadsService,
    private readonly operationLock: BackupOperationLock,
    private readonly prisma: PrismaService,
  ) {}

  getJob(): RestoreJobRecord | null {
    return this.job;
  }

  /** Файл загружен и проверен, другая операция с базой не идёт; иначе — 404/400/409 до начала ответа. */
  assertUploadReady(uploadId: string): void {
    this.uploads.takeFile(uploadId);
    this.operationLock.assertFree();
  }

  async restore(
    uploadId: string,
    actor: { id: string; email: string },
    report: (progress: RestoreProgress) => void,
  ): Promise<RestoreResult> {
    this.operationLock.acquireOrThrow('restore');
    const startedAt = Date.now();
    const databaseUrl = this.configService.getOrThrow<string>('DATABASE_URL');
    const liveDatabase = databaseNameFromUrl(databaseUrl);
    const temporaryDatabase = `${liveDatabase.slice(0, 40)}_restore_${scratchSuffix()}`;
    let temporaryCreated = false;
    let liveDropped = false;
    let upload: RestoreUploadFile;

    this.job = {
      status: 'running',
      startedAt: new Date().toISOString(),
      finishedAt: null,
      actorEmail: actor.email,
      result: null,
      error: null,
    };
    this.logger.warn(
      `Восстановление БД: ${actor.email} (${actor.id}), база ${liveDatabase}, файл ${uploadId}`,
    );

    try {
      upload = this.uploads.takeFile(uploadId);

      report({ stage: 'preparing', message: 'Создаётся временная база' });
      const params = await this.readDatabaseParams(liveDatabase);
      await this.runOrThrow(
        'psql',
        [
          ...PSQL_BASIC,
          '-c',
          `CREATE DATABASE ${quoteIdent(temporaryDatabase)} ${createDatabaseOptions(params).join(' ')}`,
        ],
        MAINTENANCE_DATABASE,
        'Не удалось создать временную базу',
      );
      temporaryCreated = true;

      report({ stage: 'restoring', message: 'Данные из файла загружаются во временную базу' });
      await this.loadDump(temporaryDatabase, upload);
      const migrations = await this.compareMigrations(temporaryDatabase);

      report({ stage: 'switching', message: 'Рабочая база заменяется' });
      await this.dropLiveDatabase(liveDatabase);
      liveDropped = true;
      const rename = await this.runTool(
        'psql',
        [
          ...PSQL_BASIC,
          '-c',
          `ALTER DATABASE ${quoteIdent(temporaryDatabase)} RENAME TO ${quoteIdent(liveDatabase)}`,
        ],
        { database: MAINTENANCE_DATABASE, timeoutMs: TOOL_TIMEOUT_MS },
      );
      if (rename.code !== 0) {
        throw new RestoreError(
          `Рабочая база удалена, но переименовать восстановленную не удалось. Данные — в базе ${temporaryDatabase}`,
          rename.stderr,
          true,
        );
      }

      await this.warmUpConnections();
      this.uploads.remove(uploadId);

      const result: RestoreResult = {
        stage: 'done',
        message: 'База восстановлена',
        fileName: upload.fileName,
        format: upload.format,
        durationMs: Date.now() - startedAt,
        migrations,
      };
      this.job = { ...this.job, status: 'done', finishedAt: new Date().toISOString(), result };
      this.logger.log(
        `База восстановлена: ${upload.fileName} (${upload.format}) за ${(result.durationMs / 1000).toFixed(1)} с`,
      );
      return result;
    } catch (error) {
      if (temporaryCreated && !liveDropped) {
        await this.dropDatabaseQuietly(temporaryDatabase);
      }
      const failure = toRestoreError(error, liveDropped);
      this.job = {
        ...this.job,
        status: 'failed',
        finishedAt: new Date().toISOString(),
        error: failure,
      };
      this.logger.error(`Восстановление БД не удалось — ${failure.message}: ${failure.detail}`);
      throw failure;
    } finally {
      this.operationLock.release('restore');
    }
  }

  /** Утилита PostgreSQL с соединением приложения; путь к ней — из PATH или из PG_PSQL_BIN/PG_RESTORE_BIN. */
  private runTool(
    tool: PgTool,
    args: string[],
    options: RunPgToolOptions = {},
  ): Promise<PgToolResult> {
    return runPgTool(this.configService.getOrThrow<string>('DATABASE_URL'), tool, args, {
      ...options,
      bin: this.configService.get<string>(TOOL_BIN_ENV[tool]) || undefined,
    });
  }

  private async runOrThrow(
    tool: 'psql',
    args: string[],
    database: string,
    message: string,
  ): Promise<void> {
    const result = await this.runTool(tool, args, {
      database,
      timeoutMs: TOOL_TIMEOUT_MS,
    });
    if (result.code !== 0) throw new RestoreError(message, result.stderr, false);
  }

  /** Параметры рабочей базы, чтобы временная получилась такой же (кодировка, порядок сортировки, владелец). */
  private async readDatabaseParams(database: string): Promise<DatabaseParams | null> {
    const sql =
      `SELECT row_to_json(d) FROM (SELECT pg_encoding_to_char(encoding) AS encoding, ` +
      `datcollate AS "collate", datctype AS "ctype", datlocprovider AS provider, ` +
      `daticulocale AS "icuLocale", pg_get_userbyid(datdba) AS owner ` +
      `FROM pg_database WHERE datname = ${quoteLiteral(database)}) d`;
    const result = await this.runTool('psql', ['-X', '-A', '-t', '-c', sql], {
      database,
      timeoutMs: TOOL_TIMEOUT_MS,
    });
    if (result.code !== 0 || !result.stdout.trim()) return null;
    return JSON.parse(result.stdout.trim()) as DatabaseParams;
  }

  /** Дамп применяется одной транзакцией: ошибка в любом операторе оставляет временную базу пустой. */
  private async loadDump(database: string, upload: RestoreUploadFile): Promise<void> {
    if (upload.format === 'custom') {
      // Без --dbname pg_restore печатает SQL в stdout вместо восстановления
      const archive = await this.runTool(
        'pg_restore',
        ['--single-transaction', '--dbname', database, upload.filePath],
        { timeoutMs: RESTORE_TIMEOUT_MS },
      );
      if (archive.code !== 0) {
        throw loadError('Архив', archive.stderr);
      }
      return;
    }

    const source = createReadStream(upload.filePath);
    const dump = await this.runTool(
      'psql',
      ['-X', '-q', '--single-transaction', '-v', 'ON_ERROR_STOP=1'],
      {
        database,
        input: upload.format === 'gzip' ? gunzipStream(source) : source,
        timeoutMs: RESTORE_TIMEOUT_MS,
      },
    );
    if (dump.code !== 0) {
      throw loadError('Дамп', dump.stderr);
    }
  }

  /** Миграции кода и восстановленной базы: после старых копий их нужно применить, для новых — обновить код. */
  private async compareMigrations(database: string): Promise<RestoreMigrations | null> {
    try {
      const migrationsDir = path.join(process.cwd(), 'prisma', 'migrations');
      if (!existsSync(migrationsDir)) return null;
      const local = (await fs.readdir(migrationsDir, { withFileTypes: true }))
        .filter((entry) => entry.isDirectory())
        .filter((entry) => existsSync(path.join(migrationsDir, entry.name, 'migration.sql')))
        .map((entry) => entry.name);
      const restored = await this.runTool(
        'psql',
        ['-X', '-A', '-t', '-c', 'SELECT migration_name FROM _prisma_migrations'],
        { database },
      );
      if (restored.code !== 0) return null; // в копии нет таблицы миграций — сравнивать не с чем
      const applied = new Set(
        restored.stdout
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean),
      );
      const known = new Set(local);
      return {
        missingInDatabase: local.filter((name) => !applied.has(name)),
        unknownToApp: [...applied].filter((name) => !known.has(name)),
      };
    } catch {
      return null; // сверка — подсказка, её сбой не должен рушить восстановление
    }
  }

  /** Соединения приложения сброшены при замене базы: первое обращение к каждому даёт ошибку — прогреваем. */
  private async warmUpConnections(): Promise<void> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await this.prisma.$queryRaw`SELECT 1`;
      } catch {
        // ожидаемо: соединение было разорвано
      }
    }
  }

  /**
   * WITH (FORCE) отключает приложение и остальные соединения — приложение переподключится само.
   * С первого раза может не получиться: соединения открываются заново, базу обрабатывает автовакуум.
   * Неудача здесь безопасна: рабочая база ещё не тронута.
   */
  private async dropLiveDatabase(database: string): Promise<void> {
    const args = [...PSQL_BASIC, '-c', `DROP DATABASE ${quoteIdent(database)} WITH (FORCE)`];
    let lastError = '';
    for (let attempt = 1; attempt <= DROP_ATTEMPTS; attempt += 1) {
      const result = await this.runTool('psql', args, {
        database: MAINTENANCE_DATABASE,
        timeoutMs: TOOL_TIMEOUT_MS,
      });
      if (result.code === 0) return;
      lastError = result.stderr;
      if (attempt < DROP_ATTEMPTS) {
        await new Promise((resolve) => setTimeout(resolve, DROP_RETRY_DELAY_MS));
      }
    }
    throw new RestoreError(
      'Не удалось освободить рабочую базу — к ней идут постоянные соединения. Повторите через пару минут',
      lastError,
      false,
    );
  }

  private async dropDatabaseQuietly(database: string): Promise<void> {
    try {
      await this.runTool(
        'psql',
        ['-X', '-c', `DROP DATABASE IF EXISTS ${quoteIdent(database)} WITH (FORCE)`],
        { database: MAINTENANCE_DATABASE, timeoutMs: TOOL_TIMEOUT_MS },
      );
    } catch {
      // временная база останется в списке — не мешает работе приложения
    }
  }
}

function createDatabaseOptions(params: DatabaseParams | null): string[] {
  if (!params) return ['TEMPLATE template0'];
  const options = [
    'TEMPLATE template0',
    `OWNER ${quoteIdent(params.owner)}`,
    `ENCODING ${quoteLiteral(params.encoding)}`,
  ];
  if (params.provider === 'i') {
    options.push(`LOCALE_PROVIDER 'i'`, `ICU_LOCALE ${quoteLiteral(params.icuLocale)}`);
  } else if (params.collate && params.ctype) {
    options.push(
      `LC_COLLATE ${quoteLiteral(params.collate)}`,
      `LC_CTYPE ${quoteLiteral(params.ctype)}`,
    );
  }
  return options;
}

function scratchSuffix(): string {
  return new Date().toISOString().replace(/[-:]/g, '').replace('T', '_').slice(0, 15);
}

/** Ошибка прав сервер пишет на своём языке: на проде английский, на локальной машине может быть русский. */
const PRIVILEGE_ERROR =
  /must be member of role|permission denied|нет полномочий|недостаточно прав/i;

function loadError(noun: 'Дамп' | 'Архив', stderr: string): RestoreError {
  const detail = stderr.trim();
  if (PRIVILEGE_ERROR.test(detail)) {
    return new RestoreError(
      'Не хватает прав: в копии есть объекты, доступные только их владельцу или суперпользователю. ' +
        'Админка восстанавливает копии от имени пользователя базы приложения',
      detail,
      false,
    );
  }
  return new RestoreError(`${noun} не восстановился во временную базу`, detail, false);
}

function toRestoreError(error: unknown, liveDropped: boolean): RestoreError {
  if (error instanceof RestoreError) return error;
  const detail = error instanceof Error ? error.message : String(error);
  return new RestoreError('Восстановление не удалось', detail, liveDropped);
}
