import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { RequestWithUser } from '../common/types/request-with-user.types';
import { UpdateInstanceModuleDto } from './dto/update-instance-module.dto';
import { InstanceModulesService } from './instance-modules.service';

/** Какие модули (направления и инструменты) включены на этом экземпляре. */
@ApiTags('admin/instance-modules')
@Controller('admin/instance-modules')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class InstanceModulesAdminController {
  constructor(private readonly instanceModules: InstanceModulesService) {}

  @Get()
  @ApiOperation({ summary: 'Модули экземпляра с признаком включённости' })
  list() {
    return this.instanceModules.list();
  }

  @Patch()
  @ApiOperation({ summary: 'Включить или выключить модуль' })
  update(@Req() req: RequestWithUser, @Body() dto: UpdateInstanceModuleDto) {
    return this.instanceModules.setEnabled(dto, req.user?.id ?? null);
  }
}
