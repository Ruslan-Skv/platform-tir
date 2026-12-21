import { Controller, Get, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { RequestWithUser } from '../../common/types/request-with-user.types';
import { AdminBackupService } from './admin-backup.service';

/**
 * Скачивание копии базы из админки (кнопка в шапке) — только суперадмину:
 * в дампе все данные сайта, включая персональные данные и зарплаты.
 */
@ApiTags('admin/backup')
@Controller('admin/backup')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
@ApiBearerAuth()
export class AdminBackupController {
  constructor(private readonly backupService: AdminBackupService) {}

  @Get('database')
  @ApiOperation({ summary: 'Скачать SQL-дамп всей базы (pg_dump); файл *.sql потоком' })
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  downloadDatabase(@Req() req: RequestWithUser, @Res() res: Response): Promise<void> {
    return this.backupService.streamDatabaseDump(res, req.user);
  }
}
