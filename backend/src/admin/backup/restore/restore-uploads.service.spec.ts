import { BadRequestException, NotFoundException } from '@nestjs/common';
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { gzipSync } from 'zlib';

import { RESTORE_CHUNK_SIZE } from './restore.constants';
import { RestoreUploadsService } from './restore-uploads.service';

const ROOT = path.join(os.tmpdir(), 'platform-tir-restore');

/** Небольшой текстовый дамп с заданным числом таблиц. */
function createDump(options: { tables?: number; complete?: boolean; migrations?: boolean } = {}) {
  const { tables = 1, complete = true, migrations = true } = options;
  const lines = ['-- PostgreSQL database dump', '', 'SET statement_timeout = 0;', ''];
  for (let table = 0; table < tables; table += 1) {
    lines.push(`CREATE TABLE public.table_${table} (id integer NOT NULL);`, '');
  }
  if (migrations) {
    lines.push('CREATE TABLE public._prisma_migrations (', '    id text NOT NULL', ');', '');
  }
  if (complete) lines.push('-- PostgreSQL database dump complete', '');
  return Buffer.from(lines.join('\n'), 'utf8');
}

/** Загружает файл частями, как это делает браузер; порядок частей можно изменить. */
async function uploadFile(
  service: RestoreUploadsService,
  content: Buffer,
  options: { fileName?: string; reverse?: boolean } = {},
) {
  const { uploadId, totalChunks } = service.start(
    options.fileName ?? 'platform_tir.sql',
    content.length,
  );
  const order = Array.from({ length: totalChunks }, (_value, index) => index);
  if (options.reverse) order.reverse();
  for (const index of order) {
    const chunk = content.subarray(index * RESTORE_CHUNK_SIZE, (index + 1) * RESTORE_CHUNK_SIZE);
    await service.writeChunk(uploadId, index, chunk);
  }
  return uploadId;
}

describe('RestoreUploadsService', () => {
  let service: RestoreUploadsService;

  beforeEach(() => {
    service = new RestoreUploadsService();
  });

  afterAll(async () => {
    await fs.rm(ROOT, { recursive: true, force: true });
  });

  it('файл размером больше одной части делится на части по 20 МБ', () => {
    const first = service.start('big.sql', RESTORE_CHUNK_SIZE + 1);
    expect(first.totalChunks).toBe(2);
    expect(first.chunkSize).toBe(RESTORE_CHUNK_SIZE);

    const second = service.start('exact.sql', RESTORE_CHUNK_SIZE * 2);
    expect(second.totalChunks).toBe(2);
    expect(second.uploadId).not.toBe(first.uploadId);
  });

  it('после загрузки файл проверяется: формат, размер, число таблиц и признак базы приложения', async () => {
    const content = createDump({ tables: 3 });
    const uploadId = await uploadFile(service, content, { fileName: 'копия.sql' });

    await expect(service.complete(uploadId)).resolves.toEqual({
      uploadId,
      fileName: 'копия.sql',
      sizeBytes: content.length,
      format: 'plain',
      tables: 4,
      hasMigrationsTable: true,
    });
  });

  it('части можно загружать в любом порядке — файл собирается целиком', async () => {
    // комментарий размером больше одной части — файл занимает две части
    const padding = 'x'.repeat(RESTORE_CHUNK_SIZE + 1024);
    const content = Buffer.from(
      [
        '-- PostgreSQL database dump',
        `-- ${padding}`,
        'CREATE TABLE public.big (id integer NOT NULL);',
        '-- PostgreSQL database dump complete',
        '',
      ].join('\n'),
    );
    // число частей сервер сообщает до загрузки
    expect(service.start('two-chunks.sql', content.length).totalChunks).toBe(2);
    const uploadId = await uploadFile(service, content, { reverse: true });

    await expect(service.complete(uploadId)).resolves.toMatchObject({
      format: 'plain',
      tables: 1,
      hasMigrationsTable: false,
    });
    // побайтное сравнение: toEqual на 20 МБ шёл бы минуту
    const file = service.takeFile(uploadId);
    expect((await fs.readFile(file.filePath)).equals(content)).toBe(true);
    expect(file).toMatchObject({ fileName: 'platform_tir.sql', format: 'plain' });
  });

  it('дамп без таблицы миграций отмечен: это не база приложения', async () => {
    const uploadId = await uploadFile(service, createDump({ migrations: false }));

    await expect(service.complete(uploadId)).resolves.toMatchObject({
      tables: 1,
      hasMigrationsTable: false,
    });
  });

  it('недостающие части перечисляются, неполный файл к восстановлению не допускается', async () => {
    const content = createDump();
    const { uploadId, totalChunks } = service.start(
      'copy.sql',
      content.length + RESTORE_CHUNK_SIZE,
    );
    expect(totalChunks).toBe(2);
    await service.writeChunk(uploadId, 1, Buffer.alloc(content.length));

    expect(service.getMissingChunks(uploadId)).toEqual([0]);
    await expect(service.complete(uploadId)).rejects.toThrow(
      'Файл загружен не полностью: не хватает 1 ч.',
    );
    expect(() => service.takeFile(uploadId)).toThrow('Файл ещё не проверен');
  });

  it('часть не того размера и с чужим номером отбрасывается', async () => {
    const { uploadId } = service.start('copy.sql', 100);

    await expect(service.writeChunk(uploadId, 0, Buffer.alloc(90))).rejects.toThrow(
      'Часть 1: ожидается 100 байт, получено 90',
    );
    await expect(service.writeChunk(uploadId, 1, Buffer.alloc(100))).rejects.toThrow(
      'Части с номером 1 в загрузке нет',
    );
    await expect(service.writeChunk(uploadId, -1, Buffer.alloc(10))).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(service.getMissingChunks(uploadId)).toEqual([0]);
  });

  it('неизвестная загрузка — 404 с советом выбрать файл заново', () => {
    expect(() => service.getMissingChunks('unknown')).toThrow(NotFoundException);
    expect(() => service.getMissingChunks('unknown')).toThrow('Загрузка не найдена или устарела');
    expect(() => service.remove('unknown')).not.toThrow();
  });

  it('файл, который не дамп PostgreSQL, отбрасывается', async () => {
    const uploadId = await uploadFile(
      service,
      Buffer.from('just some text\n'.repeat(1000), 'utf8'),
    );

    await expect(service.complete(uploadId)).rejects.toThrow('Это не дамп PostgreSQL');
  });

  it('оборванный дамп отбрасывается', async () => {
    const uploadId = await uploadFile(service, createDump({ complete: false }));

    await expect(service.complete(uploadId)).rejects.toThrow('Дамп оборван');
  });

  it('дамп в gzip распаковывается и проверяется', async () => {
    const uploadId = await uploadFile(service, gzipSync(createDump({ tables: 2 })), {
      fileName: 'copy.sql.gz',
    });

    await expect(service.complete(uploadId)).resolves.toMatchObject({
      fileName: 'copy.sql.gz',
      format: 'gzip',
      tables: 3,
      hasMigrationsTable: true,
    });
  });

  it('повреждённый gzip-архив отбрасывается', async () => {
    const uploadId = await uploadFile(
      service,
      Buffer.concat([Buffer.from([0x1f, 0x8b]), Buffer.from('not really a gzip archive')]),
    );

    await expect(service.complete(uploadId)).rejects.toThrow('Архив повреждён');
  });

  it('архив pg_dump принимается без сведений о таблицах', async () => {
    const uploadId = await uploadFile(service, Buffer.from('PGDMP\x00\x00\x00\x03rest of archive'));

    await expect(service.complete(uploadId)).resolves.toMatchObject({
      format: 'custom',
      tables: null,
      hasMigrationsTable: null,
    });
    expect(service.takeFile(uploadId)).toMatchObject({ format: 'custom' });
  });

  it('сведения о файле доступны до его удаления с сервера', async () => {
    const uploadId = await uploadFile(service, createDump());
    await service.complete(uploadId);
    const file = service.takeFile(uploadId);
    expect(file.filePath.startsWith(ROOT)).toBe(true);

    service.remove(uploadId);

    await expect(fs.stat(file.filePath)).rejects.toBeDefined();
    expect(() => service.takeFile(uploadId)).toThrow(NotFoundException);
  });
});
