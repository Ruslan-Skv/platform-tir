import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

/** Даты периодов в запросах — «ГГГГ-ММ-ДД»; null — без границы («с начала учёта» / «бессрочно»). */
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Период разряда мастера: границы действия и разряд («5 разряд»). */
export class InstallerGradePeriodDto {
  /** id существующего периода (обновление); без id создаётся новый период. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  id?: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  grade: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Matches(ISO_DATE_PATTERN, { message: 'Дата начала должна быть в формате ГГГГ-ММ-ДД' })
  dateFrom?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Matches(ISO_DATE_PATTERN, { message: 'Дата окончания должна быть в формате ГГГГ-ММ-ДД' })
  dateTo?: string | null;
}

/** Полный список периодов разряда мастера (непрерывная шкала — как общие параметры расчёта з/п). */
export class SaveInstallerGradesDto {
  @ApiProperty({ type: [InstallerGradePeriodDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => InstallerGradePeriodDto)
  periods: InstallerGradePeriodDto[];
}
