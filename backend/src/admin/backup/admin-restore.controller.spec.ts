import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { GUARDS_METADATA, INTERCEPTORS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AdminRestoreController } from './admin-restore.controller';
import { RestoreError, RestoreResult } from './database-restore.service';
import { RESTORE_CHUNK_SIZE } from './restore/restore.constants';

const actor = { id: 'user-sa', email: 'sa@example.com' };
const req = { user: actor } as never;

const CHECKING = { stage: 'preparing', message: 'Проверка файла' };
const LOADING = { stage: 'restoring', message: 'Данные из файла загружаются во временную базу' };
const RESULT: RestoreResult = {
  stage: 'done',
  message: 'База восстановлена',
  fileName: 'platform_tir.sql',
  format: 'plain',
  durationMs: 5,
  migrations: null,
};

type FakeResponse = Response & {
  statusCode: number;
  headers: Record<string, string>;
  lines: object[];
  ended: boolean;
};

/** Двойник ответа: запоминает статус, заголовки и события потока. */
function createResponse(): FakeResponse {
  const res = {
    statusCode: 200,
    headers: {},
    lines: [],
    ended: false,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    setHeader(name: string, value: string) {
      this.headers[name] = value;
    },
    write(chunk: string) {
      this.lines.push(JSON.parse(chunk));
      return true;
    },
    end() {
      this.ended = true;
    },
  };
  return res as unknown as FakeResponse;
}

describe('AdminRestoreController', () => {
  const controller = AdminRestoreController;

  /** Восстановление заменяет все данные сайта — доступ к нему не должен случайно расшириться. */
  it('доступ — только суперадмину, по JWT, на все маршруты', () => {
    expect(Reflect.getMetadata(ROLES_KEY, controller)).toEqual([UserRole.SUPER_ADMIN]);
    const guards = Reflect.getMetadata(GUARDS_METADATA, controller) as unknown[];
    expect(guards).toEqual(expect.arrayContaining([JwtAuthGuard, RolesGuard]));
  });

  it('маршрут — admin/backup/restore', () => {
    expect(Reflect.getMetadata(PATH_METADATA, controller)).toBe('admin/backup/restore');
    expect(Reflect.getMetadata(PATH_METADATA, controller.prototype.lastJob)).toBe('last');
    expect(Reflect.getMetadata(PATH_METADATA, controller.prototype.uploadChunk)).toBe(
      'upload/:uploadId/chunk/:index',
    );
  });

  it('часть дампа — не больше 20 МБ, лимит nginx не достигается', () => {
    const interceptors = Reflect.getMetadata(
      INTERCEPTORS_METADATA,
      controller.prototype.uploadChunk,
    ) as unknown[];
    type FileInterceptorInstance = { multer: { limits: object } };
    const interceptor = new (interceptors[0] as new () => FileInterceptorInstance)();

    expect(interceptor.multer.limits).toMatchObject({
      fileSize: RESTORE_CHUNK_SIZE,
      files: 1,
    });
  });
});

describe('AdminRestoreController: загрузка файла', () => {
  let uploads: Record<
    'start' | 'writeChunk' | 'getMissingChunks' | 'complete' | 'remove',
    jest.Mock
  >;
  let restoreService: Record<'assertUploadReady' | 'restore' | 'getJob', jest.Mock>;
  let controller: AdminRestoreController;

  beforeEach(() => {
    uploads = {
      start: jest
        .fn()
        .mockReturnValue({ uploadId: 'u1', chunkSize: RESTORE_CHUNK_SIZE, totalChunks: 3 }),
      writeChunk: jest.fn().mockResolvedValue(undefined),
      getMissingChunks: jest.fn().mockReturnValue([0, 2]),
      complete: jest.fn().mockResolvedValue({ uploadId: 'u1', format: 'plain' }),
      remove: jest.fn(),
    };
    restoreService = { assertUploadReady: jest.fn(), restore: jest.fn(), getJob: jest.fn() };
    controller = new AdminRestoreController(uploads as never, restoreService as never);
  });

  it('начало загрузки, проверка и отмена — работа сервиса загрузок', async () => {
    expect(controller.startUpload({ fileName: 'copy.sql', sizeBytes: 70_000_000 })).toEqual({
      uploadId: 'u1',
      chunkSize: RESTORE_CHUNK_SIZE,
      totalChunks: 3,
    });
    await expect(controller.completeUpload('u1')).resolves.toEqual({
      uploadId: 'u1',
      format: 'plain',
    });
    expect(controller.cancelUpload('u1')).toEqual({ success: true });
    expect(uploads.remove).toHaveBeenCalledWith('u1');
    expect(controller.lastJob()).toBeUndefined();
    expect(restoreService.getJob).toHaveBeenCalled();
  });

  it('часть записывается, в ответе — номера недостающих частей', async () => {
    const buffer = Buffer.alloc(1024);

    await expect(
      controller.uploadChunk('u1', 1, { buffer, size: buffer.length } as never),
    ).resolves.toEqual({ missing: [0, 2] });
    expect(uploads.writeChunk).toHaveBeenCalledWith('u1', 1, buffer);
  });

  it('пустая часть и устаревшая загрузка — ошибки до записи', async () => {
    await expect(controller.uploadChunk('u1', 1, undefined)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(uploads.writeChunk).not.toHaveBeenCalled();

    uploads.writeChunk.mockRejectedValue(new NotFoundException('Загрузка не найдена'));
    await expect(
      controller.uploadChunk('old', 0, { buffer: Buffer.alloc(1) } as never),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('AdminRestoreController: восстановление', () => {
  let restoreService: Record<'assertUploadReady' | 'restore', jest.Mock>;
  let controller: AdminRestoreController;

  beforeEach(() => {
    restoreService = { assertUploadReady: jest.fn(), restore: jest.fn() };
    controller = new AdminRestoreController({} as never, restoreService as never);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('ход восстановления пишется в ответ построчно, в конце — результат', async () => {
    restoreService.restore.mockImplementation(async (_uploadId, _actor, report) => {
      report(LOADING);
      return RESULT;
    });
    const res = createResponse();

    await controller.restore(req, { uploadId: 'u1' }, res);

    expect(restoreService.assertUploadReady).toHaveBeenCalledWith('u1');
    expect(restoreService.restore).toHaveBeenCalledWith('u1', actor, expect.any(Function));
    expect(res.statusCode).toBe(200);
    expect(res.headers).toEqual({
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
    });
    expect(res.lines).toEqual([CHECKING, LOADING, RESULT]);
    expect(res.ended).toBe(true);
  });

  it('долгий этап повторяется каждые 10 секунд — nginx не обрывает соединение', async () => {
    jest.useFakeTimers();
    let finish: (result: RestoreResult) => void = () => undefined;
    restoreService.restore.mockImplementation((_uploadId, _actor, report) => {
      report(LOADING);
      return new Promise<RestoreResult>((resolve) => {
        finish = resolve;
      });
    });
    const res = createResponse();

    const promise = controller.restore(req, { uploadId: 'u1' }, res);
    await jest.advanceTimersByTimeAsync(20_001);
    expect(res.lines).toEqual([CHECKING, LOADING, LOADING, LOADING]);
    expect(res.ended).toBe(false);

    finish(RESULT);
    await promise;
    expect(res.lines.at(-1)).toEqual(RESULT);
    expect(res.ended).toBe(true);
    // после окончания ответа повторов больше нет
    await jest.advanceTimersByTimeAsync(30_000);
    expect(res.lines).toHaveLength(5);
  });

  it('сбой восстановления — событие failed и законченный ответ', async () => {
    restoreService.restore.mockRejectedValue(
      new RestoreError('Дамп не восстановился во временную базу', 'ERROR: syntax error', false),
    );
    const res = createResponse();

    await controller.restore(req, { uploadId: 'u1' }, res);

    expect(res.lines.at(-1)).toEqual({
      stage: 'failed',
      message: 'Дамп не восстановился во временную базу',
      detail: 'ERROR: syntax error',
      databaseReplaced: false,
    });
    expect(res.ended).toBe(true);
  });

  it('непредвиденная ошибка тоже не оставляет клиента в ожидании', async () => {
    restoreService.restore.mockRejectedValue(new Error('spawn psql ENOENT'));
    const res = createResponse();

    await controller.restore(req, { uploadId: 'u1' }, res);

    expect(res.lines.at(-1)).toEqual({
      stage: 'failed',
      message: 'Восстановление не удалось',
      detail: 'spawn psql ENOENT',
      databaseReplaced: false,
    });
    expect(res.ended).toBe(true);
  });

  it('файл не готов или база занята — ошибка уходит до начала ответа', async () => {
    restoreService.assertUploadReady.mockImplementation(() => {
      throw new ConflictException('Идёт восстановление базы — дождитесь его окончания');
    });
    const res = createResponse();

    await expect(controller.restore(req, { uploadId: 'u1' }, res)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(res.lines).toEqual([]);
    expect(res.ended).toBe(false);
    expect(restoreService.restore).not.toHaveBeenCalled();
  });
});
