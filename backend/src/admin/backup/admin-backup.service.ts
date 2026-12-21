import {
  ConflictException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChildProcess, spawn } from 'child_process';
import type { Response } from 'express';
import { PG_DUMP_ARGS, buildDumpFileName, buildPgDumpEnv } from './pg-dump.config';

/** Верхняя граница времени дампа: он держит shared-блокировки таблиц, и миграция деплоя ждёт его. */
const DUMP_TIMEOUT_MS = 20 * 60_000;

/** stderr pg_dump для журнала (длинные сообщения обрываются). */
const STDERR_LIMIT = 1000;

const PG_DUMP_MISSING_MESSAGE =
  'На сервере нет утилиты pg_dump — образ backend собран без клиента PostgreSQL. Пересоберите образ.';

const DUMP_FAILED_MESSAGE =
  'pg_dump не смог прочитать базу. Причина — в журнале backend (docker compose logs backend).';

const DUMP_LOCKED_MESSAGE =
  'База сейчас занята другой операцией (например, идёт миграция). Повторите через пару минут.';

export interface DumpActor {
  id: string;
  email: string;
}

function formatSize(bytes: number): string {
  return bytes < 1048576 ? `${Math.round(bytes / 1024)} КБ` : `${(bytes / 1048576).toFixed(1)} МБ`;
}

@Injectable()
export class AdminBackupService {
  private readonly logger = new Logger(AdminBackupService.name);
  /** Одновременных дампов не бывает: второй читал бы ту же базу и мешал первому. */
  private running = false;

  constructor(private readonly configService: ConfigService) {}

  /**
   * Отдаёт в ответ SQL-дамп всей базы потоком, по мере чтения его pg_dump.
   * Заголовки отправляются с первым блоком данных: сбой pg_dump до его начала — обычная ошибка с текстом,
   * после — обрыв соединения (оборванный дамп не должен выглядеть скачанным).
   */
  async streamDatabaseDump(res: Response, actor: DumpActor): Promise<void> {
    if (this.running) {
      throw new ConflictException('Копия базы уже создаётся — дождитесь окончания скачивания');
    }
    this.running = true;
    this.logger.log(`Скачивание копии БД: ${actor.email} (${actor.id})`);

    try {
      const databaseUrl = this.configService.getOrThrow<string>('DATABASE_URL');
      const child = spawn(
        this.configService.get<string>('PG_DUMP_BIN') || 'pg_dump',
        PG_DUMP_ARGS,
        {
          env: buildPgDumpEnv(databaseUrl),
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        },
      );
      await new Promise<void>((resolve, reject) => {
        this.pipeDump(child, res, buildDumpFileName(databaseUrl), resolve, reject);
      });
    } finally {
      this.running = false;
    }
  }

  private pipeDump(
    child: ChildProcess,
    res: Response,
    fileName: string,
    resolve: () => void,
    reject: (error: HttpException) => void,
  ): void {
    const startedAt = Date.now();
    let stderr = '';
    let bytes = 0;
    let responseStarted = false;
    let clientGone = false;
    let timedOut = false;
    let done = false;

    // Клиент оборвал скачивание: pg_dump больше не нужен — без этого он дочитает базу до конца
    const onResponseClose = () => {
      if (res.writableFinished) return;
      clientGone = true;
      child.kill();
    };
    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, DUMP_TIMEOUT_MS);

    const finish = (error?: HttpException) => {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      res.removeListener('close', onResponseClose);
      if (error) reject(error);
      else resolve();
    };

    const abort = (reason: string) => {
      this.logger.error(`Копия БД оборвана — ${reason}`);
      res.destroy();
    };

    res.once('close', onResponseClose);

    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (text: string) => {
      stderr = `${stderr}${text}`.slice(0, STDERR_LIMIT);
    });

    child.stdout?.on('data', (chunk: Buffer) => {
      bytes += chunk.length;
    });

    // Первый блок данных: pg_dump подключился и читает базу — теперь можно отдавать заголовки
    child.stdout?.once('data', (chunk: Buffer) => {
      responseStarted = true;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      res.setHeader('Cache-Control', 'no-store');
      // nginx отдаёт поток сразу, а не копит в буфере и на диске: прогресс реальный, отмена мгновенная
      res.setHeader('X-Accel-Buffering', 'no');
      res.write(chunk);
      child.stdout?.pipe(res, { end: false });
    });

    child.once('error', (error) => {
      if (done) return;
      if (!responseStarted) {
        this.logger.error(`pg_dump не запущен: ${error.message}`);
        finish(new ServiceUnavailableException(PG_DUMP_MISSING_MESSAGE));
        return;
      }
      abort(`ошибка процесса pg_dump: ${error.message}`);
      finish();
    });

    child.once('close', (code) => {
      if (done) return;
      if (clientGone) {
        this.logger.warn(`Скачивание копии БД отменено (${fileName})`);
        finish();
        return;
      }
      if (code === 0) {
        const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
        this.logger.log(`Копия БД готова: ${fileName}, ${formatSize(bytes)}, ${seconds} с`);
        res.end();
        finish();
        return;
      }
      const reason = timedOut
        ? `превышено время дампа (${DUMP_TIMEOUT_MS / 60000} мин)`
        : `pg_dump завершился с кодом ${code}: ${stderr.trim() || 'без сообщений'}`;
      if (responseStarted) {
        abort(reason);
        finish();
        return;
      }
      this.logger.error(`Копия БД не создана — ${reason}`);
      // Блокировки на все таблицы pg_dump берёт до начала дампа (под statement_timeout = --lock-wait-timeout):
      // занятая таблица отпадает ещё до потока. Текст ошибки — на языке сервера: на проде английский,
      // на локальной машине может быть русский
      const locked = /lock timeout|statement timeout|тайм-аут/i.test(stderr);
      finish(new InternalServerErrorException(locked ? DUMP_LOCKED_MESSAGE : DUMP_FAILED_MESSAGE));
    });
  }
}
