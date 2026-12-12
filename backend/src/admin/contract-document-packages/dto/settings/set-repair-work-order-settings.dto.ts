import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class SetRepairWorkOrderSettingsDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  markupPercent: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  taxPercent: number;

  /**
   * С какого дня действуют налог и наценка: «ГГГГ-ММ-ДД», только сегодняшний или будущий.
   * Не задан — с момента сохранения. Договоры, подписанные раньше, остаются по прежним значениям.
   */
  @IsOptional()
  @IsString()
  @MaxLength(10)
  applyFromDate?: string;
}
