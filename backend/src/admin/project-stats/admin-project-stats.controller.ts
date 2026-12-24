import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AdminProjectStatsService } from './admin-project-stats.service';

export interface ProjectStatsResponse {
  /** Строки кода всего проекта (backend + frontend) без комментариев и пустых строк; null — посчитать нечем. */
  linesOfCode: number | null;
}

/**
 * Строки кода проекта — индикатор в шапке дашборда, только суперадмину:
 * прочим ролям админки эта цифра не нужна, поэтому они её и не получают.
 */
@ApiTags('admin/project-stats')
@Controller('admin/project-stats')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
@ApiBearerAuth()
export class AdminProjectStatsController {
  constructor(private readonly projectStatsService: AdminProjectStatsService) {}

  @Get()
  @ApiOperation({ summary: 'Строки кода проекта (cloc)' })
  async getProjectStats(): Promise<ProjectStatsResponse> {
    return { linesOfCode: await this.projectStatsService.getLinesOfCode() };
  }
}
