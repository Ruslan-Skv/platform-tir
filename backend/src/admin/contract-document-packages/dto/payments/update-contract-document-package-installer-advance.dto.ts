import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDateString, IsEnum, IsNumber, IsOptional, IsString, NotEquals } from 'class-validator';

import { InstallerAdvancePaymentMethodDto } from './payment.enums';

export class UpdateContractDocumentPackageInstallerAdvanceDto {
  @ApiPropertyOptional({ description: 'Мастер из справочника (CRM → Мастера)' })
  @IsOptional()
  @IsString()
  installerId?: string;

  @ApiPropertyOptional({ description: 'Дата выдачи аванса' })
  @IsOptional()
  @IsDateString()
  paidAt?: string;

  /** Отрицательная сумма — удержание (напр. мастер переполучил авансы по договору). */
  @ApiPropertyOptional({ description: 'Сумма со знаком, руб.: аванс > 0, удержание < 0' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @NotEquals(0, { message: 'Сумма не может быть нулевой' })
  amount?: number;

  @ApiPropertyOptional({
    enum: InstallerAdvancePaymentMethodDto,
    description: 'Способ оплаты: CASH — наличные, BANK — банк; null — сбросить',
  })
  @IsOptional()
  @IsEnum(InstallerAdvancePaymentMethodDto)
  paymentMethod?: InstallerAdvancePaymentMethodDto | null;

  @ApiPropertyOptional({ description: 'Комментарий (за что выдан аванс); null — сбросить' })
  @IsOptional()
  @IsString()
  note?: string | null;
}
