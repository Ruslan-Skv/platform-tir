import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { RequestWithUser } from '../../common/types/request-with-user.types';
import { DatabaseRestoreService, RestoreError } from './database-restore.service';
import { RESTORE_CHUNK_SIZE } from './restore/restore.constants';
import { RestoreUploadsService } from './restore/restore-uploads.service';
import { RestoreDatabaseDto, StartRestoreUploadDto } from './restore/dto/restore.dto';

/** nginx обрывает ответ без данных через 60 секунд — текущий этап повторяется чаще. */
const HEARTBEAT_MS = 10_000;

/**
 * Восстановление базы из файла дампа — только суперадмину: заменяет все данные сайта.
 * Файл уходит частями (лимит тела запроса в nginx — 25 МБ), затем сервер его проверяет,
 * и только по отдельному запросу заменяет базу, отчитываясь потоком событий.
 */
@ApiTags('admin/backup')
@Controller('admin/backup/restore')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
@ApiBearerAuth()
export class AdminRestoreController {
  constructor(
    private readonly uploads: RestoreUploadsService,
    private readonly restoreService: DatabaseRestoreService,
  ) {}

  @Post('upload')
  @ApiOperation({ summary: 'Начать загрузку дампа: размер части и их число' })
  startUpload(@Body() dto: StartRestoreUploadDto) {
    return this.uploads.start(dto.fileName, dto.sizeBytes);
  }

  @Put('upload/:uploadId/chunk/:index')
  @ApiOperation({
    summary: 'Загрузить часть дампа (multipart, поле chunk); ответ — номера недостающих частей',
  })
  // Частей у большого файла сотни, а общий лимит — 100 запросов в минуту
  @Throttle({ default: { limit: 2000, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('chunk', { limits: { fileSize: RESTORE_CHUNK_SIZE, files: 1 } }))
  async uploadChunk(
    @Param('uploadId') uploadId: string,
    @Param('index', ParseIntPipe) index: number,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file) {
      throw new BadRequestException('Часть файла не передана');
    }
    await this.uploads.writeChunk(uploadId, index, file.buffer);
    return { missing: this.uploads.getMissingChunks(uploadId) };
  }

  @Post('upload/:uploadId/complete')
  @ApiOperation({ summary: 'Проверить загруженный файл и допустить его к восстановлению' })
  completeUpload(@Param('uploadId') uploadId: string) {
    return this.uploads.complete(uploadId);
  }

  @Delete('upload/:uploadId')
  @ApiOperation({ summary: 'Отменить загрузку и удалить файл с сервера' })
  cancelUpload(@Param('uploadId') uploadId: string) {
    this.uploads.remove(uploadId);
    return { success: true };
  }

  @Get('last')
  @ApiOperation({ summary: 'Текущее или последнее восстановление' })
  lastJob() {
    return this.restoreService.getJob();
  }

  @Post()
  @ApiOperation({
    summary: 'Заменить базу данных загруженным дампом; ответ — поток событий (ndjson)',
  })
  async restore(
    @Req() req: RequestWithUser,
    @Body() dto: RestoreDatabaseDto,
    @Res() res: Response,
  ): Promise<void> {
    this.restoreService.assertUploadReady(dto.uploadId);
    res.status(HttpStatus.OK);
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Accel-Buffering', 'no');

    let last: object = { stage: 'preparing', message: 'Проверка файла' };
    const write = (event: object) => {
      if (!res.writableEnded) res.write(`${JSON.stringify(event)}\n`);
    };
    const heartbeat = setInterval(() => write(last), HEARTBEAT_MS);
    write(last);

    try {
      // Если клиент отключится, восстановление всё равно доходит до конца: прервать его нельзя
      const result = await this.restoreService.restore(dto.uploadId, req.user, (progress) => {
        last = progress;
        write(progress);
      });
      last = result;
      write(result);
    } catch (error) {
      const failure =
        error instanceof RestoreError
          ? error
          : new RestoreError(
              'Восстановление не удалось',
              error instanceof Error ? error.message : String(error),
              false,
            );
      write({
        stage: 'failed',
        message: failure.message,
        detail: failure.detail,
        databaseReplaced: failure.databaseReplaced,
      });
    } finally {
      clearInterval(heartbeat);
      res.end();
    }
  }
}
