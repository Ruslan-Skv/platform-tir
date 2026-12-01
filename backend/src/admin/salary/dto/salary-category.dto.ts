import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { SalaryPeriodDatesDto } from './salary-period.dto';

export type SalaryRoleValue = 'MANAGER' | 'SURVEYOR' | 'LEAD_SPECIALIST' | 'BRIGADIER';

export const SALARY_ROLE_VALUES: readonly SalaryRoleValue[] = [
  'MANAGER',
  'SURVEYOR',
  'LEAD_SPECIALIST',
  'BRIGADIER',
] as const;

export class CreateSalaryCategoryDto {
  @IsString()
  @Length(2, 50)
  code: string;

  @IsString()
  @Length(2, 100)
  name: string;

  /** Процент ведущего специалиста (ВС), % — ставка первого периода направления */
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  vsPercent?: number;

  /** Доля з/п менеджера при заключении (0.7 / 0.5 / 0.8) */
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  splitSign?: number;

  /** Доля з/п менеджера при закрытии (0.3 / 0.5 / 0.2) */
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  splitClose?: number;

  /** Процент менеджера по умолчанию, % */
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  managerPercent?: number;

  /** Процент замерщика по умолчанию, % */
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  surveyorPercent?: number;

  /** Процент бригадира по умолчанию, % */
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  brigadierPercent?: number;

  /** Минимальная предоплата по договору для начала расчёта з/п, % (0 — без ограничения) */
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  minPrepaidPercent?: number;

  /** Пользователь — ведущий специалист направления (получатель з/п ВС); '' / null — не назначен. */
  @IsOptional()
  @IsString()
  leadSpecialistUserId?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

/**
 * Справочные поля направления. Ставки сюда не входят — они датированы и меняются
 * через PUT /settings/categories/:id/rates («применить ставки с даты»).
 */
export class UpdateSalaryCategoryDto {
  @IsOptional()
  @IsString()
  @Length(2, 50)
  code?: string;

  @IsOptional()
  @IsString()
  @Length(2, 100)
  name?: string;

  @IsOptional()
  @IsString()
  leadSpecialistUserId?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

/** Ставки направления на период (непрерывная шкала). */
export class SalaryCategoryRatesPeriodDto extends SalaryPeriodDatesDto {
  /** Процент ведущего специалиста (ВС), % */
  @IsNumber()
  @Min(0)
  @Max(100)
  vsPercent: number;

  /** Доля з/п менеджера при заключении (0.7 / 0.5 / 0.8) */
  @IsNumber()
  @Min(0)
  @Max(1)
  splitSign: number;

  /** Доля з/п менеджера при закрытии (0.3 / 0.5 / 0.2) */
  @IsNumber()
  @Min(0)
  @Max(1)
  splitClose: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  managerPercent: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  surveyorPercent: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  brigadierPercent: number;

  /** Минимальная предоплата по договору для начала расчёта з/п, % */
  @IsNumber()
  @Min(0)
  @Max(100)
  minPrepaidPercent: number;
}

/** Полный список периодов ставок направления. */
export class SaveSalaryCategoryRatesDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SalaryCategoryRatesPeriodDto)
  periods: SalaryCategoryRatesPeriodDto[];
}

export class UpsertSalaryRateRuleDto {
  /** id существующего правила (обновление); без id создаётся новое. */
  @IsOptional()
  @IsString()
  id?: string;

  /** Правило для конкретного офиса (пусто — все офисы) */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  officeId?: string | null;

  /** Должность */
  @IsOptional()
  @IsIn(SALARY_ROLE_VALUES)
  role?: SalaryRoleValue;

  /** Процент от базы, % */
  @IsNumber()
  @Min(0)
  @Max(100)
  percent: number;

  /** Начало действия правила (включительно); пусто — с начала учёта. */
  @IsOptional()
  @IsString()
  dateFrom?: string | null;

  /** Конец действия правила (включительно); пусто — бессрочно. */
  @IsOptional()
  @IsString()
  dateTo?: string | null;

  /** Отключённое правило не участвует в расчёте. */
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
