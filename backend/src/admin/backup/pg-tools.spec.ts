import { ChildProcess, spawn } from 'child_process';
import { EventEmitter } from 'events';
import { PassThrough, Readable } from 'stream';

import { databaseNameFromUrl, quoteIdent, quoteLiteral, runPgTool, spawnPgTool } from './pg-tools';

jest.mock('child_process', () => ({ spawn: jest.fn() }));

const DATABASE_URL = 'postgresql://platform_user:secret@postgres:5432/platform_tir';

type FakeChild = Omit<ChildProcess, 'stdin' | 'stdout' | 'stderr' | 'kill'> & {
  kill: jest.Mock;
  stdin: PassThrough;
  stdout: PassThrough;
  stderr: PassThrough;
};

/** Двойник утилиты: потоки — настоящие, close/error — вручную. */
function createChild(): FakeChild {
  const child = new EventEmitter() as unknown as FakeChild;
  child.kill = jest.fn();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  return child;
}

describe('pg-tools', () => {
  let child: FakeChild;

  beforeEach(() => {
    child = createChild();
    (spawn as jest.Mock).mockReturnValue(child);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  it('имена и значения экранируются', () => {
    expect(quoteIdent('a"b')).toBe('"a""b"');
    expect(quoteLiteral("it's")).toBe("'it''s'");
  });

  it('имя базы — из строки соединения приложения', () => {
    expect(databaseNameFromUrl(DATABASE_URL)).toBe('platform_tir');
    expect(databaseNameFromUrl(`${DATABASE_URL}?schema=public&connection_limit=5`)).toBe(
      'platform_tir',
    );
    expect(databaseNameFromUrl('postgresql://u:p@postgres:5432/%D0%B1%D0%B0%D0%B7%D0%B0')).toBe(
      'база',
    );
  });

  it('запускает утилиту с тем же соединением, что и приложение', () => {
    const process = spawnPgTool(DATABASE_URL, 'psql', ['-X', '-c', 'SELECT 1'], 'postgres');

    const [bin, args, options] = (spawn as jest.Mock).mock.calls[0];
    expect(bin).toBe('psql');
    expect(args).toEqual(['--no-password', '-X', '-c', 'SELECT 1']);
    expect(options.env).toMatchObject({
      PGHOST: 'postgres',
      PGPORT: '5432',
      PGUSER: 'platform_user',
      PGPASSWORD: 'secret',
      PGDATABASE: 'postgres',
    });
    expect(process.stdin).toBe(child.stdin);
  });

  it('без другой базы утилита подключается к базе приложения', () => {
    spawnPgTool(DATABASE_URL, 'pg_restore', ['--list', 'file.dump']);

    const [bin, args, options] = (spawn as jest.Mock).mock.calls[0];
    expect(bin).toBe('pg_restore');
    expect(args).toEqual(['--no-password', '--list', 'file.dump']);
    expect(options.env.PGDATABASE).toBe('platform_tir');
  });

  it('путь к утилите можно задать — для машины, где клиент PostgreSQL не в PATH', async () => {
    const promise = runPgTool(DATABASE_URL, 'psql', ['-X'], {
      bin: 'C:/Program Files/PostgreSQL/16/bin/psql.exe',
    });

    expect((spawn as jest.Mock).mock.calls[0][0]).toBe(
      'C:/Program Files/PostgreSQL/16/bin/psql.exe',
    );
    child.emit('close', 0);
    await expect(promise).resolves.toMatchObject({ code: 0 });
  });

  it('возвращает код завершения и вывод утилиты', async () => {
    const promise = runPgTool(DATABASE_URL, 'psql', ['-c', 'SELECT 1'], { database: 'postgres' });
    expect(child.stdin.writableEnded).toBe(true);
    child.stdout.write('1\n');
    child.stderr.write('notice\n');
    child.emit('close', 0);

    await expect(promise).resolves.toEqual({ code: 0, stdout: '1\n', stderr: 'notice\n' });
  });

  it('дамп передаётся утилите через stdin и читается до конца', async () => {
    const received: string[] = [];
    const input = Readable.from(['-- PostgreSQL database dump\n', 'SELECT 1;\n']);
    // утилита читает свой stdin — читаем, пока источник не закончится
    const read = (async () => {
      for await (const chunk of child.stdin) received.push(chunk.toString());
    })();

    const promise = runPgTool(DATABASE_URL, 'psql', ['-X'], { database: 'temp', input });
    await read;
    expect(received.join('')).toBe('-- PostgreSQL database dump\nSELECT 1;\n');
    expect(child.stdin.writableEnded).toBe(true);
    child.emit('close', 3);

    await expect(promise).resolves.toMatchObject({ code: 3 });
  });

  it('сбой утилиты на середине дампа не роняет приложение: ошибка записи в stdin глушится', async () => {
    const input = new PassThrough();
    const promise = runPgTool(DATABASE_URL, 'psql', ['-X'], { input });
    input.write('-- PostgreSQL database dump\n');
    child.stdin.emit('error', new Error('write EPIPE')); // утилита уже завершилась, дамп ещё пишется
    child.emit('close', 3);

    await expect(promise).resolves.toMatchObject({ code: 3 });
    expect(input.destroyed).toBe(true);
  });

  it('сломанный источник (обрыв gzip) останавливает утилиту', async () => {
    const input = new PassThrough();
    const promise = runPgTool(DATABASE_URL, 'psql', ['-X'], { input });
    input.emit('error', new Error('unexpected end of file'));

    expect(child.kill).toHaveBeenCalled();
    child.emit('close', null);
    await expect(promise).resolves.toMatchObject({ code: null });
  });

  it('зависшая утилита останавливается по таймауту', async () => {
    jest.useFakeTimers();
    const promise = runPgTool(DATABASE_URL, 'psql', ['-X'], { timeoutMs: 5000 });
    await jest.advanceTimersByTimeAsync(5000);

    expect(child.kill).toHaveBeenCalledTimes(1);
    child.emit('close', null);
    await expect(promise).resolves.toMatchObject({ code: null });
  });

  it('утилита не установлена — ошибка запуска', async () => {
    const promise = runPgTool(DATABASE_URL, 'psql', ['-X']);
    child.emit('error', new Error('spawn psql ENOENT'));

    await expect(promise).rejects.toThrow('spawn psql ENOENT');
  });

  it('длинный вывод обрезается', async () => {
    const promise = runPgTool(DATABASE_URL, 'psql', ['-X']);
    child.stdout.write('x'.repeat(70 * 1024));
    child.stderr.write('y'.repeat(3000));
    child.emit('close', 1);

    const result = await promise;
    expect(result.stdout).toHaveLength(64 * 1024);
    expect(result.stderr).toHaveLength(2000);
  });
});
