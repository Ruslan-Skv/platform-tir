import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ConvertLeadToMeasurementDto } from './dto/convert-lead-to-measurement.dto';
import { UpdateLeadDto } from './dto/update-lead.dto';
import { AdminLeadsService } from './admin-leads.service';
import { AdminLeadsConvertService } from './services/admin-leads-convert.service';
import { isLeadSource, isLeadStatus } from './lead.types';

type RequestWithUser = {
  user?: { id?: string; role?: string };
};

@ApiTags('admin/leads')
@Controller('admin/leads')
@SkipThrottle()
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class AdminLeadsController {
  constructor(
    private readonly adminLeads: AdminLeadsService,
    private readonly convert: AdminLeadsConvertService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Единая лента входящих заявок' })
  list(
    @Req() req: RequestWithUser,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('source') source?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
  ) {
    const pageNum = Math.max(1, page ? parseInt(page, 10) : 1);
    const limitNum = Math.min(100, Math.max(1, limit ? parseInt(limit, 10) : 20));
    const allowedSources = this.adminLeads.resolveAllowedSources(req.user?.role ?? '');

    return this.adminLeads.listLeads({
      page: pageNum,
      limit: limitNum,
      source: source && isLeadSource(source) ? source : undefined,
      status: status && isLeadStatus(status) ? status : undefined,
      search,
      allowedSources,
    });
  }

  @Get(':leadId')
  @ApiOperation({ summary: 'Одна заявка из единой ленты' })
  getOne(@Req() req: RequestWithUser, @Param('leadId') leadId: string) {
    const allowedSources = this.adminLeads.resolveAllowedSources(req.user?.role ?? '');
    return this.adminLeads.getLead(decodeURIComponent(leadId), allowedSources);
  }

  @Patch(':leadId')
  @ApiOperation({ summary: 'Обновить статус или заметку менеджера' })
  update(@Req() req: RequestWithUser, @Param('leadId') leadId: string, @Body() dto: UpdateLeadDto) {
    const allowedSources = this.adminLeads.resolveAllowedSources(req.user?.role ?? '');
    return this.adminLeads.updateLead(decodeURIComponent(leadId), dto, allowedSources);
  }

  @Post(':leadId/convert/measurement')
  @ApiOperation({
    summary:
      'Заявка → замер: карточка клиента по телефону и замер с данными заявки; заявка — в «В работе»',
  })
  convertToMeasurement(
    @Req() req: RequestWithUser,
    @Param('leadId') leadId: string,
    @Body() dto: ConvertLeadToMeasurementDto,
  ) {
    if (!req.user?.id) throw new UnauthorizedException('Требуется вход в админку');
    const allowedSources = this.adminLeads.resolveAllowedSources(req.user?.role ?? '');
    return this.convert.toMeasurement(
      decodeURIComponent(leadId),
      dto ?? {},
      { id: req.user.id },
      allowedSources,
    );
  }

  @Delete(':leadId')
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN')
  @ApiOperation({ summary: 'Удалить заявку (только SUPER_ADMIN, для тестирования)' })
  remove(@Req() req: RequestWithUser, @Param('leadId') leadId: string) {
    const allowedSources = this.adminLeads.resolveAllowedSources(req.user?.role ?? '');
    return this.adminLeads.deleteLead(decodeURIComponent(leadId), allowedSources);
  }
}
