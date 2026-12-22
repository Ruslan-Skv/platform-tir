import { ChildProcess, spawn } from 'child_process';
import { Readable, Writable } from 'stream';
import { buildPgDumpEnv } from './pg-dump.config';

export type PgTool = 'psql' | 'pg_restore';

export interface PgToolResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

interface PgToolProcess {
  child: ChildProcess;
  stdin: Writable;
  stdout: Readable;
  stderr: Readable;
}

export interface RunPgToolOptions {
  database?: string;
  /** Поток SQL на stdin (дамп); без него stdin закрывается. */
  input?: Readable;
  timeoutMs?: number;
  /** Путь к утилите, если её нет в PATH (локальная разработка); без него — как у pg_dump, из PATH. */
  bin?: string;
}

/** Вывод утилиты нужен только для результата запроса и текста ошибки — длинный обрезается. */
const STDOUT_LIMIT = 64 * 1024;
const STDERR_LIMIT = 2000;

const DEFAULT_TIMEOUT_MS = 60_000;

export function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

export function quoteLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/** Имя базы приложения из строки соединения. */
export function databaseNameFromUrl(databaseUrl: string): string {
  return decodeURIComponent(new URL(databaseUrl).pathname.slice(1));
}

/** Клиентская утилита PostgreSQL (psql, pg_restore) с тем же соединением, что и приложение. */
export function spawnPgTool(
  databaseUrl: string,
  tool: PgTool,
  args: string[],
  database?: string,
  bin: string = tool,
): PgToolProcess {
  const env = buildPgDumpEnv(databaseUrl);
  if (database) {
    env.PGDATABASE = database;
  }
  const child = spawn(bin, ['--no-password', ...args], {
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  // stdio у процесса — 'pipe', поэтому потоки всегда есть
  return {
    child,
    stdin: child.stdin as Writable,
    stdout: child.stdout as Readable,
    stderr: child.stderr as Readable,
  };
}

/**
 * Дожидается завершения утилиты.
 * По таймауту процесс останавливается — зависшая утилита не держит операцию с базой.
 */
export async function runPgTool(
  databaseUrl: string,
  tool: PgTool,
  args: string[],
  options: RunPgToolOptions = {},
): Promise<PgToolResult> {
  const {
    child,
    stdin,
    stdout,
    stderr: errorOutput,
  } = spawnPgTool(databaseUrl, tool, args, options.database, options.bin);
  let stdoutText = '';
  let stderrText = '';

  return new Promise<PgToolResult>((resolve, reject) => {
    stdout.setEncoding('utf8');
    stdout.on('data', (text: string) => {
      stdoutText = `${stdoutText}${text}`.slice(0, STDOUT_LIMIT);
    });
    errorOutput.setEncoding('utf8');
    errorOutput.on('data', (text: string) => {
      stderrText = `${stderrText}${text}`.slice(0, STDERR_LIMIT);
    });
    // Процесс оборвал чтение (ошибка в дампе) — источник тоже останавливаем
    stdin.on('error', () => undefined);
    // Источник сломался (обрыв gzip): процесс убивается, чтобы недописанный дамп не применился
    options.input?.on('error', () => child.kill());

    const timeout = setTimeout(() => child.kill(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);

    child.once('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.once('close', (code) => {
      clearTimeout(timeout);
      options.input?.destroy();
      resolve({ code, stdout: stdoutText, stderr: stderrText });
    });

    if (options.input) {
      options.input.pipe(stdin);
    } else {
      stdin.end();
    }
  });
}
