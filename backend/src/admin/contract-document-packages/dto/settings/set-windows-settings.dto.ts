import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class SetWindowsContractSettingsDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3650)
  defaultWorkPeriodDays?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  windowsWorkOrderMarkupPercent?: number;

  /**
   * С какого дня действует наценка: «ГГГГ-ММ-ДД», только сегодняшний или будущий.
   * Не задан — с момента сохранения. Договоры, подписанные раньше, остаются по прежнему значению.
   */
  @IsOptional()
  @IsString()
  @MaxLength(10)
  applyFromDate?: string;
}
