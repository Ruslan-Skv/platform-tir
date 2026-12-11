import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsNumber, IsString, MaxLength, NotEquals, ValidateIf } from 'class-validator';

/**
 * Строка ведомости: аванс по договору (packageId) либо выдача денег без
 * привязки к договору — тогда обязателен purpose («Назначение выдачи»).
 */
export class CreateInstallerAdvanceSheetItemDto {
  @ApiPropertyOptional({
    description: 'Договор (пакет документов); null — выдача без привязки к договору',
  })
  @ValidateIf((o) => !o.purpose)
  @IsString()
  packageId?: string;

  @ApiPropertyOptional({
    description: 'Назначение выдачи для строки без договора (обязательно, если packageId не задан)',
  })
  @ValidateIf((o) => !o.packageId)
  @IsString()
  @MaxLength(500)
  purpose?: string;

  /** Отрицательная сумма — удержание (напр. мастер переполучил авансы по договору). */
  @ApiProperty({ description: 'Сумма со знаком, руб.: аванс > 0, удержание < 0' })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @NotEquals(0, { message: 'Сумма не может быть нулевой' })
  amount: number;
}
