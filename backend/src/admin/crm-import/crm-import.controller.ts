import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { RequestWithUser } from '../../common/types/request-with-user.types';
import { CRM_IMPORT_KIND_LABELS, CRM_IMPORT_KINDS, type CrmImportKind } from './crm-import.columns';
import { CrmImportService } from './crm-import.service';
import { parseApplyOptions, type CrmImportRunsQueryDto } from './dto/crm-import.dto';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const FILE_LIMIT = 10 * 1024 * 1024;

/**
 * Импорт из Excel в CRM (клиенты, замеры, договоры): мета → шаблон → предпросмотр → применение.
 * Файл — multipart-поле `file`; вид и опции — в query (у multipart нет тела JSON).
 * Доступ — суперадмин и администратор: импорт меняет базу целиком.
 */
@ApiTags('CRM — импорт из Excel')
@ApiBearerAuth()
@Controller('admin/crm-import')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SUPER_ADMIN', 'ADMIN')
export class CrmImportController {
  constructor(private readonly service: CrmImportService) {}

  @Get('meta')
  @ApiOperation({ summary: 'Виды импорта, колонки, допустимые значения, сотрудники и направления' })
  meta() {
    return this.service.meta();
  }

  @Get('template')
  @ApiOperation({ summary: 'Шаблон xlsx для вида импорта' })
  async template(@Query('kind') kindRaw: string | undefined, @Res() res: Response) {
    const kind = this.assertKind(kindRaw);
    const buffer = await this.service.buildTemplate(kind);
    const fileName = `Шаблон импорта — ${CRM_IMPORT_KIND_LABELS[kind]}.xlsx`;
    res.setHeader('Content-Type', XLSX_MIME);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="import-${kind}.xlsx"; filename*=UTF-8''=${encodeURIComponent(fileName)}`,
    );
    res.end(buffer);
  }

  @Get('runs')
  @ApiOperation({ summary: 'Журнал импортов (последние сверху)' })
  runs(@Query() query: CrmImportRunsQueryDto) {
    const limit = Number.parseInt(query.limit ?? '20', 10);
    return this.service.runs(Number.isFinite(limit) ? limit : 20);
  }

  @Post('preview')
  @ApiOperation({ summary: 'Предпросмотр файла: что прочитано, с чем свяжется, ошибки' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: FILE_LIMIT } }))
  preview(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Query('kind') kindRaw: string | undefined,
  ) {
    const kind = this.assertKind(kindRaw);
    const upload = this.assertFile(file);
    return this.service.preview(kind, upload);
  }

  @Post('apply')
  @ApiOperation({ summary: 'Применить импорт: создать/дополнить записи по строкам файла' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: FILE_LIMIT } }))
  apply(
    @Req() req: RequestWithUser,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Query('kind') kindRaw: string | undefined,
    @Query('options') optionsRaw?: string,
  ) {
    const kind = this.assertKind(kindRaw);
    const upload = this.assertFile(file);
    let options;
    try {
      options = parseApplyOptions(optionsRaw);
    } catch (err) {
      throw new BadRequestException(err instanceof Error ? err.message : 'Неверные опции');
    }
    return this.service.apply(kind, upload, options, req.user.id);
  }

  private assertKind(raw: string | undefined): CrmImportKind {
    if (!raw || !(CRM_IMPORT_KINDS as readonly string[]).includes(raw)) {
      throw new BadRequestException(`Укажите kind: ${CRM_IMPORT_KINDS.join(' / ')}`);
    }
    return raw as CrmImportKind;
  }

  private assertFile(file: Express.Multer.File | undefined): {
    buffer: Buffer;
    originalname: string;
  } {
    if (!file?.buffer?.length) {
      throw new BadRequestException('Прикрепите файл Excel/CSV (.xlsx, .xls, .csv)');
    }
    return { buffer: file.buffer, originalname: file.originalname || 'файл' };
  }
}
