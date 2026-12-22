import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
  Request,
} from '@nestjs/common';
import { CustomersService } from './customers.service';
import { CustomersMergeService } from './merge/customers-merge.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { CreateInteractionDto } from './dto/create-interaction.dto';
import { MergeCustomersDto } from './dto/merge-customers.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RequestWithUser } from '../../common/types/request-with-user.types';

const CRM_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'MODERATOR',
  'SUPPORT',
  'MANAGER',
  'TECHNOLOGIST',
  'BRIGADIER',
  'LEAD_SPECIALIST_FURNITURE',
  'LEAD_SPECIALIST_WINDOWS_DOORS',
  'SURVEYOR',
  'DRIVER',
  'INSTALLER',
] as const;

@Controller('admin/customers')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...CRM_ROLES)
export class CustomersController {
  constructor(
    private readonly customersService: CustomersService,
    private readonly customersMergeService: CustomersMergeService,
  ) {}

  @Post()
  create(@Body() createCustomerDto: CreateCustomerDto, @Request() req: RequestWithUser) {
    return this.customersService.create(createCustomerDto, req.user?.id);
  }

  /**
   * Объединение карточек-дублей: связи дубля переходят на основную карточку, дубль уходит
   * в корзину с отметкой «объединена в …». Только суперадмин: действие необратимо
   * (дубль не восстанавливается) и переносит договоры и расчёты.
   */
  @Post('merge')
  @Roles('SUPER_ADMIN')
  mergeCustomers(@Body() dto: MergeCustomersDto, @Request() req: RequestWithUser) {
    return this.customersMergeService.merge({
      sourceId: dto.sourceCustomerId,
      targetId: dto.targetCustomerId,
      actorUserId: req.user?.id,
    });
  }

  @Get()
  findAll(
    @Query('status') status?: string,
    @Query('stage') stage?: string,
    @Query('managerId') managerId?: string,
    @Query('search') search?: string,
    @Query('entityType') entityType?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.customersService.findAll({
      status,
      stage,
      managerId,
      search,
      entityType: entityType?.trim() || undefined,
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 20,
    });
  }

  @Get('trash')
  findTrash(
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.customersService.findTrash({
      search,
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 25,
    });
  }

  @Get('directory')
  findClientDirectory(
    @Query('search') search?: string,
    @Query('entityType') entityType?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('sortBy') sortBy?: string,
    @Query('sortOrder') sortOrder?: string,
    @Query('createdById') createdById?: string,
    @Query('expandObjectAddresses') expandObjectAddresses?: string,
  ) {
    const sortByNorm =
      sortBy === 'createdAt' ||
      sortBy === 'displayName' ||
      sortBy === 'lastMeasurementDate' ||
      sortBy === 'lastContractDate'
        ? sortBy
        : undefined;
    const sortOrderNorm = sortOrder === 'desc' || sortOrder === 'asc' ? sortOrder : undefined;
    return this.customersService.findClientDirectory({
      search,
      entityType: entityType?.trim() || undefined,
      createdById: createdById?.trim() || undefined,
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 25,
      sortBy: sortByNorm,
      sortOrder: sortOrderNorm,
      expandObjectAddresses:
        expandObjectAddresses === '1' ||
        expandObjectAddresses === 'true' ||
        expandObjectAddresses === 'yes',
    });
  }

  @Get('funnel')
  getFunnelStats(@Query('managerId') managerId?: string) {
    return this.customersService.getFunnelStats(managerId);
  }

  @Get('follow-ups')
  getUpcomingFollowUps(@Query('managerId') managerId?: string, @Query('days') days?: string) {
    return this.customersService.getUpcomingFollowUps(managerId, days ? parseInt(days, 10) : 7);
  }

  /** Превалидация формы: живые карточки, совпадающие по телефону/email/ФИО+телефону. */
  @Get('duplicate-check')
  duplicateCheck(
    @Query('phone') phone?: string,
    @Query('phones') phones?: string,
    @Query('email') email?: string,
    @Query('firstName') firstName?: string,
    @Query('lastName') lastName?: string,
    @Query('patronymic') patronymic?: string,
    @Query('excludeId') excludeId?: string,
  ) {
    return this.customersService.findPotentialDuplicates(
      {
        phones: phones
          ? phones
              .split(',')
              .map((p) => p.trim())
              .filter(Boolean)
          : phone?.trim()
            ? [phone.trim()]
            : [],
        email: email?.trim() || null,
        firstName: firstName?.trim() || null,
        lastName: lastName?.trim() || null,
        extendedProfile: patronymic?.trim() ? { patronymic: patronymic.trim() } : null,
      },
      excludeId?.trim() || undefined,
    );
  }

  @Get(':id/history')
  getHistory(@Param('id') id: string) {
    return this.customersService.getHistory(id);
  }

  @Get(':id/links-count')
  getLinksCount(@Param('id') id: string) {
    return this.customersService.getLinksCount(id);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.customersService.findOne(id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateCustomerDto: UpdateCustomerDto,
    @Request() req: RequestWithUser,
  ) {
    return this.customersService.update(id, updateCustomerDto, req.user?.id);
  }

  @Delete(':id')
  moveToTrash(@Param('id') id: string, @Request() req: RequestWithUser) {
    return this.customersService.moveToTrash(id, req.user?.id);
  }

  @Post(':id/restore')
  restoreFromTrash(@Param('id') id: string, @Request() req: RequestWithUser) {
    return this.customersService.restoreFromTrash(id, req.user?.id);
  }

  @Post(':id/interactions')
  addInteraction(
    @Param('id') id: string,
    @Body() createInteractionDto: Omit<CreateInteractionDto, 'customerId'>,
    @Request() req: RequestWithUser,
  ) {
    return this.customersService.addInteraction(req.user.id, {
      ...createInteractionDto,
      customerId: id,
    } as CreateInteractionDto);
  }

  @Get(':id/interactions')
  getInteractions(
    @Param('id') id: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.customersService.getInteractions(
      id,
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 20,
    );
  }

  @Patch(':id/assign/:managerId')
  assignManager(@Param('id') id: string, @Param('managerId') managerId: string) {
    return this.customersService.assignManager(id, managerId);
  }
}
