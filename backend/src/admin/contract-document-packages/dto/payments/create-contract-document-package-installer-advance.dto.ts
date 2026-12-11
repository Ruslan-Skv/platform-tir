import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDateString, IsEnum, IsNumber, IsOptional, IsString, NotEquals } from 'class-validator';

import { InstallerAdvancePaymentMethodDto } from './payment.enums';

export class CreateContractDocumentPackageInstallerAdvanceDto {
  @ApiProperty({ description: 'Мастер из справочника (CRM → Мастера)' })
  @IsString()
  installerId: string;

  @ApiProperty({ description: 'Дата выдачи аванса' })
  @IsDateString()
  paidAt: string;

  /** Отрицательная сумма — удержание (напр. мастер переполучил авансы по договору). */
  @ApiProperty({ description: 'Сумма со знаком, руб.: аванс > 0, удержание < 0' })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @NotEquals(0, { message: 'Сумма не может быть нулевой' })
  amount: number;

  @ApiPropertyOptional({
    enum: InstallerAdvancePaymentMethodDto,
    description: 'Способ оплаты: CASH — наличные, BANK — банк',
  })
  @IsOptional()
  @IsEnum(InstallerAdvancePaymentMethodDto)
  paymentMethod?: InstallerAdvancePaymentMethodDto;

  @ApiPropertyOptional({ description: 'Комментарий (за что выдан аванс)' })
  @IsOptional()
  @IsString()
  note?: string;
}
