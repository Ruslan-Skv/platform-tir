import { Body, Controller, Delete, Get, Param, Patch, Post, Put, UseGuards } from '@nestjs/common';

import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { SalarySettingsService } from './services/salary-settings.service';
import { SalaryPeriodSettingsService } from './services/salary-period-settings.service';
import {
  SaveSalaryEmployeeSalaryPeriodsDto,
  SaveSalaryEmployeeTransportPeriodsDto,
  SaveSalaryGlobalParamsDto,
  SaveSalarySalesPlanPeriodsDto,
  UpdateSalaryBrigadierDto,
  UpdateSalaryMaterialsLeadDto,
} from './dto/save-salary-global-settings.dto';
import {
  CreateSalaryCategoryDto,
  SaveSalaryCategoryRatesDto,
  UpdateSalaryCategoryDto,
  UpsertSalaryRateRuleDto,
} from './dto/salary-category.dto';

/**
 * Настройки расчёта з/п. Просмотр — роли раздела, изменение — только суперадмин.
 * Числовые параметры (налог, дисциплина, премии, ставки, оклады, планы) действуют
 * по периодам — значения берутся на дату события, поэтому смена настроек не меняет
 * расчёт за прошедшие периоды.
 */
const SALARY_SECTION_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'LEAD_SPECIALIST_FURNITURE',
  'LEAD_SPECIALIST_WINDOWS_DOORS',
] as const;

@Controller('admin/salary/settings')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...SALARY_SECTION_ROLES)
export class SalarySettingsController {
  constructor(
    private readonly settings: SalarySettingsService,
    private readonly periods: SalaryPeriodSettingsService,
  ) {}

  @Get()
  getSettings() {
    return this.settings.getSettings();
  }

  // --- Общие параметры (непрерывная шкала периодов) и назначение бригадира ---

  @Put('global-params')
  @Roles('SUPER_ADMIN')
  saveGlobalParams(@Body() dto: SaveSalaryGlobalParamsDto) {
    return this.periods.saveGlobalParams(dto);
  }

  @Put('global')
  @Roles('SUPER_ADMIN')
  saveBrigadier(@Body() dto: UpdateSalaryBrigadierDto) {
    return this.settings.saveBrigadier(dto);
  }

  /** Ведущий специалист по «Материалам» — получатель фонда ВС с оплат журнала ДП. */
  @Put('materials-lead-specialist')
  @Roles('SUPER_ADMIN')
  saveMaterialsLeadSpecialist(@Body() dto: UpdateSalaryMaterialsLeadDto) {
    return this.settings.saveMaterialsLeadSpecialist(dto);
  }

  // --- Оклады, доплаты «транспортные» и планы продаж: периоды по сотруднику ---

  @Put('employee-salaries/:userId')
  @Roles('SUPER_ADMIN')
  saveEmployeeSalaries(
    @Param('userId') userId: string,
    @Body() dto: SaveSalaryEmployeeSalaryPeriodsDto,
  ) {
    return this.periods.saveEmployeeSalaryPeriods(userId, dto);
  }

  @Delete('employee-salaries/:userId')
  @Roles('SUPER_ADMIN')
  removeEmployeeSalaries(@Param('userId') userId: string) {
    return this.periods.removeEmployeeSalaries(userId);
  }

  @Put('employee-transports/:userId')
  @Roles('SUPER_ADMIN')
  saveEmployeeTransports(
    @Param('userId') userId: string,
    @Body() dto: SaveSalaryEmployeeTransportPeriodsDto,
  ) {
    return this.periods.saveEmployeeTransportPeriods(userId, dto);
  }

  @Delete('employee-transports/:userId')
  @Roles('SUPER_ADMIN')
  removeEmployeeTransports(@Param('userId') userId: string) {
    return this.periods.removeEmployeeTransports(userId);
  }

  @Put('sales-plans/:userId')
  @Roles('SUPER_ADMIN')
  saveSalesPlans(@Param('userId') userId: string, @Body() dto: SaveSalarySalesPlanPeriodsDto) {
    return this.periods.saveSalesPlanPeriods(userId, dto);
  }

  @Delete('sales-plans/:userId')
  @Roles('SUPER_ADMIN')
  removeSalesPlans(@Param('userId') userId: string) {
    return this.periods.removeSalesPlans(userId);
  }

  // --- Направления: справочники, ставки по периодам, правила по офисам ---

  @Post('categories')
  @Roles('SUPER_ADMIN')
  createCategory(@Body() dto: CreateSalaryCategoryDto) {
    return this.settings.createCategory(dto);
  }

  @Patch('categories/:id')
  @Roles('SUPER_ADMIN')
  updateCategory(@Param('id') id: string, @Body() dto: UpdateSalaryCategoryDto) {
    return this.settings.updateCategory(id, dto);
  }

  @Delete('categories/:id')
  @Roles('SUPER_ADMIN')
  removeCategory(@Param('id') id: string) {
    return this.settings.removeCategory(id);
  }

  @Put('categories/:id/rates')
  @Roles('SUPER_ADMIN')
  saveCategoryRates(@Param('id') id: string, @Body() dto: SaveSalaryCategoryRatesDto) {
    return this.periods.saveCategoryRates(id, dto);
  }

  @Put('categories/:id/rate-rules')
  @Roles('SUPER_ADMIN')
  upsertRateRule(@Param('id') id: string, @Body() dto: UpsertSalaryRateRuleDto) {
    return this.settings.upsertRateRule(id, dto);
  }

  @Delete('categories/:id/rate-rules/:ruleId')
  @Roles('SUPER_ADMIN')
  removeRateRule(@Param('id') id: string, @Param('ruleId') ruleId: string) {
    return this.settings.removeRateRule(id, ruleId);
  }
}
