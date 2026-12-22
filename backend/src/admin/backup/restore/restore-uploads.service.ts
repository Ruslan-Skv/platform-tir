import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { createReadStream } from 'fs';
import { closeSync, mkdirSync, openSync, promises as fs, rmSync } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Readable } from 'stream';
import { gunzipStream } from './gzip-stream';
import { RESTORE_CHUNK_SIZE, RESTORE_UPLOAD_TTL_MS, RestoreFileFormat } from './restore.constants';

/** Начало текстового дампа: за ним следует «-- PostgreSQL database dump». */
const DUMP_HEAD = '-- PostgreSQL database dump';

/** Завершающая строка дампа (после неё идёт ещё \unrestrict). */
const DUMP_TAIL = /^-- PostgreSQL database dump complete\s*$/m;

/** Сколько незавершённой строки помнится до следующего блока — хватает на начало любой команды дампа. */
const LINE_PREFIX_LIMIT = 256;

/** Сигнатура архива pg_dump (custom-формат). */
const CUSTOM_MAGIC = 'PGDMP';

/** Начало gzip-архива. */
const GZIP_MAGIC = [0x1f, 0x8b];

const MIGRATIONS_TABLE = /^CREATE TABLE ("?public"?\.)?"?_prisma_migrations"? \(/;

const NOT_A_DUMP_MESSAGE =
  'Это не дамп PostgreSQL: файл должен начинаться со строки «-- PostgreSQL database dump» ' +
  'или быть архивом pg_dump (.dump)';
const TRUNCATED_MESSAGE =
  'Дамп оборван: в конце нет строки «PostgreSQL database dump complete». Загрузите файл целиком';
const BROKEN_GZIP_MESSAGE = 'Архив повреждён — не распаковывается';

export interface RestoreUploadInfo {
  uploadId: string;
  fileName: string;
  sizeBytes: number;
  format: RestoreFileFormat;
  /** Сколько таблиц создаёт дамп; для архива pg_dump неизвестно. */
  tables: number | null;
  /** Есть ли в дампе таблица миграций Prisma — признак того, что это копия базы приложения. */
  hasMigrationsTable: boolean | null;
}

/** Файл загруженного дампа, готовый к восстановлению. */
export interface RestoreUploadFile {
  fileName: string;
  filePath: string;
  format: RestoreFileFormat;
}

interface UploadSession {
  fileName: string;
  sizeBytes: number;
  totalChunks: number;
  received: Set<number>;
  createdAt: number;
  dir: string;
  filePath: string;
  info: RestoreUploadInfo | null;
}

interface DumpScan {
  head: string;
  tail: string;
  tables: number;
  hasMigrationsTable: boolean;
}

function detectFormat(head: Buffer): RestoreFileFormat {
  if (head.subarray(0, CUSTOM_MAGIC.length).toString('latin1') === CUSTOM_MAGIC) return 'custom';
  if (head[0] === GZIP_MAGIC[0] && head[1] === GZIP_MAGIC[1]) return 'gzip';
  return 'plain';
}

/**
 * Загрузка файла дампа на сервер по частям и его проверка.
 * Файл складывается на диск в каталог временных файлов; описание загрузки — в памяти процесса.
 */
@Injectable()
export class RestoreUploadsService {
  private readonly root = path.join(os.tmpdir(), 'platform-tir-restore');
  private readonly sessions = new Map<string, UploadSession>();

  constructor() {
    // Недокачанные файлы прошлого запуска процесса ни к чему: их описания потеряны
    rmSync(this.root, { recursive: true, force: true });
    mkdirSync(this.root, { recursive: true });
  }

  start(
    fileName: string,
    sizeBytes: number,
  ): { uploadId: string; chunkSize: number; totalChunks: number } {
    this.sweepExpired();
    const uploadId = randomUUID();
    const dir = path.join(this.root, uploadId);
    mkdirSync(dir);
    const filePath = path.join(dir, 'dump');
    closeSync(openSync(filePath, 'w'));
    const totalChunks = Math.ceil(sizeBytes / RESTORE_CHUNK_SIZE);
    this.sessions.set(uploadId, {
      fileName,
      sizeBytes,
      totalChunks,
      received: new Set(),
      createdAt: Date.now(),
      dir,
      filePath,
      info: null,
    });
    return { uploadId, chunkSize: RESTORE_CHUNK_SIZE, totalChunks };
  }

  /** Номера частей, которых ещё нет, — чтобы браузер дозагружал только их. */
  getMissingChunks(uploadId: string): number[] {
    return this.missingChunks(this.getSession(uploadId));
  }

  async writeChunk(uploadId: string, index: number, data: Buffer): Promise<void> {
    const session = this.getSession(uploadId);
    if (!Number.isInteger(index) || index < 0 || index >= session.totalChunks) {
      throw new BadRequestException(`Части с номером ${index} в загрузке нет`);
    }
    const offset = index * RESTORE_CHUNK_SIZE;
    const expectedBytes = Math.min(RESTORE_CHUNK_SIZE, session.sizeBytes - offset);
    if (data.length !== expectedBytes) {
      throw new BadRequestException(
        `Часть ${index + 1}: ожидается ${expectedBytes} байт, получено ${data.length}`,
      );
    }
    const handle = await fs.open(session.filePath, 'r+');
    try {
      await handle.write(data, 0, data.length, offset);
    } finally {
      await handle.close();
    }
    session.received.add(index);
  }

  /** Проверяет загруженный файл: это целый дамп PostgreSQL, а не случайный или оборванный файл. */
  async complete(uploadId: string): Promise<RestoreUploadInfo> {
    const session = this.getSession(uploadId);
    if (session.info) return session.info;

    const missing = this.missingChunks(session);
    if (missing.length > 0) {
      throw new BadRequestException(`Файл загружен не полностью: не хватает ${missing.length} ч.`);
    }
    const { size } = await fs.stat(session.filePath);
    if (size !== session.sizeBytes) {
      throw new BadRequestException(
        'Размер файла не совпадает с заявленным — начните загрузку заново',
      );
    }

    const head = Buffer.alloc(CUSTOM_MAGIC.length);
    const handle = await fs.open(session.filePath, 'r');
    try {
      await handle.read(head, 0, head.length, 0);
    } finally {
      await handle.close();
    }
    const format = detectFormat(head);

    let tables: number | null = null;
    let hasMigrationsTable: boolean | null = null;
    if (format !== 'custom') {
      const scan = await this.scan(session.filePath, format === 'gzip');
      if (!scan.head.startsWith('--') || !scan.head.includes(DUMP_HEAD)) {
        throw new BadRequestException(NOT_A_DUMP_MESSAGE);
      }
      if (!DUMP_TAIL.test(scan.tail)) {
        throw new BadRequestException(TRUNCATED_MESSAGE);
      }
      tables = scan.tables;
      hasMigrationsTable = scan.hasMigrationsTable;
    }

    session.info = {
      uploadId,
      fileName: session.fileName,
      sizeBytes: session.sizeBytes,
      format,
      tables,
      hasMigrationsTable,
    };
    return session.info;
  }

  /** Файл, готовый к восстановлению (после полной загрузки и проверки). */
  takeFile(uploadId: string): RestoreUploadFile {
    const session = this.getSession(uploadId);
    if (!session.info) {
      throw new BadRequestException('Файл ещё не проверен — дождитесь окончания загрузки');
    }
    return {
      fileName: session.info.fileName,
      filePath: session.filePath,
      format: session.info.format,
    };
  }

  remove(uploadId: string): void {
    const session = this.sessions.get(uploadId);
    if (!session) return;
    rmSync(session.dir, { recursive: true, force: true });
    this.sessions.delete(uploadId);
  }

  private getSession(uploadId: string): UploadSession {
    const session = this.sessions.get(uploadId);
    if (!session) {
      throw new NotFoundException('Загрузка не найдена или устарела — выберите файл заново');
    }
    return session;
  }

  private missingChunks(session: UploadSession): number[] {
    const missing: number[] = [];
    for (let index = 0; index < session.totalChunks; index += 1) {
      if (!session.received.has(index)) missing.push(index);
    }
    return missing;
  }

  /** Читает дамп (распаковывая gzip) и собирает сведения о нём. */
  private async scan(filePath: string, gunzip: boolean): Promise<DumpScan> {
    const source = createReadStream(filePath);
    const stream: Readable = gunzip ? gunzipStream(source) : source;
    const scan: DumpScan = { head: '', tail: '', tables: 0, hasMigrationsTable: false };
    // строка, разорванная на границе блоков, досчитывается со следующим блоком;
    // распознаётся только начало строки — остальной хвост не нужен, иначе строка
    // в десятки мегабайт (длинное значение в одной строке) перекладывалась бы целиком каждый блок
    let carry = '';
    try {
      for await (const chunk of stream) {
        const text = Buffer.from(chunk as Buffer).toString('latin1');
        if (!scan.head) scan.head = text.slice(0, 256);
        const lines = `${carry}${text}`.split('\n');
        carry = (lines.pop() ?? '').slice(0, LINE_PREFIX_LIMIT);
        for (const line of lines) {
          if (line.startsWith('CREATE TABLE ')) scan.tables += 1;
          if (MIGRATIONS_TABLE.test(line)) scan.hasMigrationsTable = true;
        }
        scan.tail = `${scan.tail}${text}`.slice(-4096);
      }
    } catch {
      source.destroy();
      throw new BadRequestException(gunzip ? BROKEN_GZIP_MESSAGE : 'Файл не читается');
    }
    return scan;
  }

  private sweepExpired(): void {
    const now = Date.now();
    for (const [uploadId, session] of this.sessions) {
      if (now - session.createdAt > RESTORE_UPLOAD_TTL_MS) this.remove(uploadId);
    }
  }
}
