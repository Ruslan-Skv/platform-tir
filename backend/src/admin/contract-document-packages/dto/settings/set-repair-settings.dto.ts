import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class SetRepairContractSettingsDto {
  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3650)
  defaultWorkPeriodDays?: number;

  /** Минимальная оплата для Акта начала работ по ремонту, % (1–100). */
  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  workStartMinPayPercent?: number;

  /**
   * С какого дня действует порог оплаты: «ГГГГ-ММ-ДД», только сегодняшний или будущий.
   * Не задан — с момента сохранения. Договоры, подписанные раньше, остаются по прежнему значению.
   */
  @IsOptional()
  @IsString()
  @MaxLength(10)
  applyFromDate?: string;
}

export class ApplyRepairWorkPeriodToAllDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3650)
  workPeriodDays: number;
}
