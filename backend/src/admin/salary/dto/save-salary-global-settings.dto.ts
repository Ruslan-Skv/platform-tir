import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { SalaryDayBasis } from '@prisma/client';
import { Type } from 'class-transformer';
import { SalaryPeriodDatesDto } from './salary-period.dto';

/** Назначение получателя фонда на период: ведущий направления, ведущий по «Материалам», бригадир. */
export class SalaryAssignmentPeriodDto extends SalaryPeriodDatesDto {
  /** Сотрудник-получатель; '' / null — не назначен. */
  @IsOptional()
  @IsString()
  userId?: string | null;
}

/** Полный список периодов назначения (непрерывная шкала; пустой — никогда не был назначен). */
export class SaveSalaryAssignmentPeriodsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SalaryAssignmentPeriodDto)
  periods: SalaryAssignmentPeriodDto[];
}

/** Общие параметры на период: налог, дисциплина, премии за места, «QR + Н». */
export class SalaryGlobalParamsPeriodDto extends SalaryPeriodDatesDto {
  /** Налог, удерживаемый из фондов, % */
  @IsNumber()
  @Min(0)
  @Max(100)
  taxPercent: number;

  @IsBoolean()
  workModeEnforced: boolean;

  /** Удержание из оклада за каждое опоздание/ранний уход, ₽. */
  @IsNumber()
  @Min(0)
  workModePenaltyRub: number;

  @IsBoolean()
  autoCloseEnforced: boolean;

  /** Удержание из оклада за каждое автозакрытие рабочего дня, ₽. */
  @IsNumber()
  @Min(0)
  autoClosePenaltyRub: number;

  @IsBoolean()
  cashQrBonusEnforced: boolean;

  /** Премия «QR + Н»: процент от не терминальных продаж месяца, %. */
  @IsNumber()
  @Min(0)
  @Max(100)
  cashQrBonusPercent: number;

  @IsBoolean()
  truancyEnforced: boolean;

  /** Премии за места по итогам продаж месяца (журнал ДП), ₽. */
  @IsNumber()
  @Min(0)
  salesBonusFirstPlace: number;

  @IsNumber()
  @Min(0)
  salesBonusSecondPlace: number;

  @IsNumber()
  @Min(0)
  salesBonusThirdPlace: number;

  /** Минимальный уровень продаж менеджера за месяц для права на премию, ₽. */
  @IsNumber()
  @Min(0)
  salesBonusMinSales: number;

  /** «Материалы»: % менеджера от суммы оплаты журнала ДП с направлением «Материалы». */
  @IsNumber()
  @Min(0)
  @Max(100)
  materialsManagerPercent: number;

  /** «Материалы»: % ведущего специалиста от суммы оплаты. */
  @IsNumber()
  @Min(0)
  @Max(100)
  materialsVsPercent: number;

  /** «Материалы»: удерживать налог из фонда ВС (по умолчанию налог не применяется). */
  @IsBoolean()
  materialsTaxEnforced: boolean;
}

/** Полный список периодов общих параметров (непрерывная шкала). */
export class SaveSalaryGlobalParamsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SalaryGlobalParamsPeriodDto)
  periods: SalaryGlobalParamsPeriodDto[];
}

export class SalaryEmployeeSalaryPeriodDto extends SalaryPeriodDatesDto {
  /** Месячный оклад, ₽. */
  @IsNumber()
  @Min(0)
  monthlySalary: number;

  /** Способ деления оклада на дневные доли: по календарным дням (по умолчанию) или по рабочим дням графика. */
  @IsOptional()
  @IsEnum(SalaryDayBasis)
  dayBasis?: SalaryDayBasis;
}

/** Полный список периодов оклада сотрудника. */
export class SaveSalaryEmployeeSalaryPeriodsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SalaryEmployeeSalaryPeriodDto)
  periods: SalaryEmployeeSalaryPeriodDto[];
}

export class SalaryEmployeeTransportPeriodDto extends SalaryPeriodDatesDto {
  /** Месячная сумма доплаты «транспортные», ₽. */
  @IsNumber()
  @Min(0)
  monthlyAmount: number;
}

/** Полный список периодов доплаты «транспортные» сотрудника. */
export class SaveSalaryEmployeeTransportPeriodsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SalaryEmployeeTransportPeriodDto)
  periods: SalaryEmployeeTransportPeriodDto[];
}

export class SalaryManagerSalesPlanPeriodDto extends SalaryPeriodDatesDto {
  /** Пороги объёма продаж за месяц, ₽; 0 — порог не задан. */
  @IsNumber()
  @Min(0)
  threshold1: number;

  @IsNumber()
  @Min(0)
  threshold2: number;

  @IsNumber()
  @Min(0)
  threshold3: number;

  /** Премия за достижение порога, % от з/п менеджера по договорам. */
  @IsNumber()
  @Min(0)
  @Max(100)
  percent1: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  percent2: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  percent3: number;
}

/** Полный список периодов плана продаж менеджера. */
export class SaveSalarySalesPlanPeriodsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SalaryManagerSalesPlanPeriodDto)
  periods: SalaryManagerSalesPlanPeriodDto[];
}
