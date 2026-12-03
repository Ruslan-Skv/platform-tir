import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { SalaryAssignmentKind } from '@prisma/client';

import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { SalarySettingsService } from './services/salary-settings.service';
import { SalaryPeriodSettingsService } from './services/salary-period-settings.service';
import {
  SaveSalaryAssignmentPeriodsDto,
  SaveSalaryEmployeeSalaryPeriodsDto,
  SaveSalaryEmployeeTransportPeriodsDto,
  SaveSalaryGlobalParamsDto,
  SaveSalarySalesPlanPeriodsDto,
} from './dto/save-salary-global-settings.dto';
import {
  CreateSalaryCategoryDto,
  SaveSalaryCategoryRatesDto,
  UpdateSalaryCategoryDto,
  UpsertSalaryRateRuleDto,
} from './dto/salary-category.dto';

/**
 * Настройки расчёта з/п. Просмотр — роли раздела, изменение — только суперадмин.
 * Числовые параметры (налог, дисциплина, премии, ставки, оклады, планы) и назначения
 * получателей фондов действуют по периодам — значения берутся на дату события, поэтому
 * смена настроек не меняет расчёт за прошедшие периоды.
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

  // --- Общие параметры (непрерывная шкала периодов) ---

  @Put('global-params')
  @Roles('SUPER_ADMIN')
  saveGlobalParams(@Body() dto: SaveSalaryGlobalParamsDto) {
    return this.periods.saveGlobalParams(dto);
  }

  // --- Назначения получателей фондов по периодам: бригадир, ведущий по «Материалам» ---

  @Put('assignments/:kind')
  @Roles('SUPER_ADMIN')
  saveAssignment(@Param('kind') kind: string, @Body() dto: SaveSalaryAssignmentPeriodsDto) {
    return this.periods.saveAssignmentPeriods(this.assignmentKind(kind, false), null, dto);
  }

  /** Ведущий специалист направления: периоды назначения. */
  @Put('assignments/:kind/:categoryId')
  @Roles('SUPER_ADMIN')
  saveCategoryAssignment(
    @Param('kind') kind: string,
    @Param('categoryId') categoryId: string,
    @Body() dto: SaveSalaryAssignmentPeriodsDto,
  ) {
    return this.periods.saveAssignmentPeriods(this.assignmentKind(kind, true), categoryId, dto);
  }

  /** Вид назначения из маршрута: глобальный (без направления) либо ведущий направления. */
  private assignmentKind(kind: string, withCategory: boolean): SalaryAssignmentKind {
    const value = kind.toUpperCase() as SalaryAssignmentKind;
    if (!Object.values(SalaryAssignmentKind).includes(value)) {
      throw new BadRequestException(`Неизвестный вид назначения: ${kind}`);
    }
    const isLead = value === SalaryAssignmentKind.LEAD;
    if (isLead !== withCategory) {
      throw new BadRequestException(
        isLead
          ? 'Для ведущего направления укажите направление'
          : 'Направление указывается только для ведущего направления',
      );
    }
    return value;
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
