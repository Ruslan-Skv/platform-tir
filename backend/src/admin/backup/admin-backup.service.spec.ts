import {
  ConflictException,
  InternalServerErrorException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ChildProcess, spawn } from 'child_process';
import { EventEmitter } from 'events';
import { PassThrough, Writable } from 'stream';
import type { Response } from 'express';

import { AdminBackupService } from './admin-backup.service';
import { BackupOperationLock } from './backup-operation.lock';

jest.mock('child_process', () => ({ spawn: jest.fn() }));

const DATABASE_URL = 'postgresql://platform_user:secret@postgres:5432/platform_tir?schema=public';
const actor = { id: 'user-sa', email: 'sa@example.com' };

/** Сервис с собственным замком операций; замок можно занять заранее. */
function createService(lock = new BackupOperationLock()): AdminBackupService {
  return new AdminBackupService(
    {
      get: jest.fn().mockReturnValue(undefined),
      getOrThrow: jest.fn().mockReturnValue(DATABASE_URL),
    } as never,
    lock,
  );
}

type FakeChild = Omit<ChildProcess, 'stdout' | 'stderr' | 'kill'> & {
  kill: jest.Mock;
  stdout: PassThrough;
  stderr: PassThrough;
};

/** Двойник pg_dump: stdout/stderr — настоящие потоки, close/error — вручную. */
function createChild(): FakeChild {
  const child = new EventEmitter() as unknown as FakeChild;
  child.kill = jest.fn();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  return child;
}

/** Двойник ответа: настоящий Writable (для pipe) с методами express Response. */
function createResponse() {
  const written: Buffer[] = [];
  const res = new Writable({
    write(chunk, _encoding, callback) {
      written.push(Buffer.from(chunk));
      callback();
    },
  }) as unknown as Response & { written: Buffer[] };
  res.setHeader = jest.fn();
  res.end = jest.fn();
  res.destroy = jest.fn();
  res.written = written;
  return res;
}

describe('AdminBackupService', () => {
  let child: FakeChild;

  beforeEach(() => {
    jest.useFakeTimers();
    child = createChild();
    (spawn as jest.Mock).mockReturnValue(child);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  it('пока идёт восстановление базы, дамп не запускается', async () => {
    const lock = new BackupOperationLock();
    lock.acquireOrThrow('restore');

    await expect(
      createService(lock).streamDatabaseDump(createResponse(), actor),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(spawn).not.toHaveBeenCalled();
  });

  it('отдаёт дамп потоком с именем файла и завершает ответ', async () => {
    const res = createResponse();
    const service = createService();
    const promise = service.streamDatabaseDump(res, actor);

    child.stdout.write('-- PostgreSQL database dump\n');
    expect(res.setHeader).toHaveBeenCalledWith(
      'Content-Disposition',
      expect.stringMatching(
        /^attachment; filename="platform_tir_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}\.sql"$/,
      ),
    );
    expect(res.setHeader).toHaveBeenCalledWith('X-Accel-Buffering', 'no');
    child.stdout.write('-- PostgreSQL database dump complete\n');
    child.stdout.end();
    child.emit('close', 0);

    await expect(promise).resolves.toBeUndefined();
    expect(Buffer.concat(res.written).toString()).toBe(
      '-- PostgreSQL database dump\n-- PostgreSQL database dump complete\n',
    );
    expect(res.end).toHaveBeenCalled();
  });

  it('запускает pg_dump с параметрами дампа и соединением с базой приложения', async () => {
    const res = createResponse();
    const promise = createService().streamDatabaseDump(res, actor);
    const [bin, args, options] = (spawn as jest.Mock).mock.calls[0];
    expect(bin).toBe('pg_dump');
    expect(args).toEqual(['--format=plain', '--lock-wait-timeout=30s', '--no-password']);
    expect(options.env).toMatchObject({
      PGHOST: 'postgres',
      PGUSER: 'platform_user',
      PGPASSWORD: 'secret',
      PGDATABASE: 'platform_tir',
    });
    child.emit('close', 1);
    await expect(promise).rejects.toBeInstanceOf(InternalServerErrorException);
  });

  it('сбой pg_dump до начала дампа — ошибка с текстом, заголовки не отправлены', async () => {
    const res = createResponse();
    const promise = createService().streamDatabaseDump(res, actor);
    child.stderr.write('pg_dump: error: connection to server failed\n');
    child.emit('close', 1);

    await expect(promise).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(res.setHeader).not.toHaveBeenCalled();
    expect(res.destroy).not.toHaveBeenCalled();
  });

  it('занятая таблица — ошибка с советом повторить позже', async () => {
    const res = createResponse();
    const promise = createService().streamDatabaseDump(res, actor);
    child.stderr.write(
      'pg_dump: error: query failed: ERROR:  canceling statement due to lock timeout\n',
    );
    child.emit('close', 1);

    await expect(promise).rejects.toMatchObject({
      message:
        'База сейчас занята другой операцией (например, идёт миграция). Повторите через пару минут.',
    });
  });

  it.each([
    'pg_dump: error: query failed: ERROR:  canceling statement due to statement timeout',
    'pg_dump: error: query failed: ERROR:  выполнение оператора отменено из-за тайм-аута',
  ])('текст ошибки сервера о занятой таблице (%s)', async (serverError) => {
    const res = createResponse();
    const promise = createService().streamDatabaseDump(res, actor);
    child.stderr.write(`${serverError}\n`);
    child.emit('close', 1);

    await expect(promise).rejects.toMatchObject({
      message: expect.stringContaining('База сейчас занята'),
    });
  });

  it('сбой pg_dump после начала дампа — соединение оборвано, файл не выглядит скачанным', async () => {
    const res = createResponse();
    const promise = createService().streamDatabaseDump(res, actor);
    child.stdout.write('-- PostgreSQL database dump\n');
    child.emit('close', 1);

    await expect(promise).resolves.toBeUndefined();
    expect(res.destroy).toHaveBeenCalled();
    expect(res.end).not.toHaveBeenCalled();
  });

  it('pg_dump не установлен — понятная ошибка', async () => {
    const res = createResponse();
    const promise = createService().streamDatabaseDump(res, actor);
    child.emit('error', new Error('spawn pg_dump ENOENT'));

    await expect(promise).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(res.setHeader).not.toHaveBeenCalled();
  });

  it('обрыв скачивания клиентом останавливает pg_dump', async () => {
    const res = createResponse();
    const promise = createService().streamDatabaseDump(res, actor);
    child.stdout.write('-- PostgreSQL database dump\n');
    res.emit('close');

    expect(child.kill).toHaveBeenCalled();
    child.emit('close', null);
    await expect(promise).resolves.toBeUndefined();
  });

  it('пока идёт один дамп, второй не запускается', async () => {
    const service = createService();
    const res = createResponse();
    const first = service.streamDatabaseDump(res, actor);
    await expect(service.streamDatabaseDump(createResponse(), actor)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(spawn).toHaveBeenCalledTimes(1);

    child.stdout.write('-- PostgreSQL database dump\n');
    child.emit('close', 0);
    await first;

    const second = service.streamDatabaseDump(createResponse(), actor);
    expect(spawn).toHaveBeenCalledTimes(2);
    child.emit('close', 1);
    await expect(second).rejects.toBeInstanceOf(InternalServerErrorException);
  });
});
