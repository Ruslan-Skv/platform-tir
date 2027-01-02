import { PaymentForm, PaymentType } from '@prisma/client';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class PaymentLinkQrDto {
  @ApiProperty({ description: 'Картинка QR-кода (относительная ссылка /uploads/...)' })
  @IsString()
  @MaxLength(320)
  url: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;
}

export class CreatePaymentLinkDto {
  @ApiPropertyOptional({ description: 'Пакет договора (для ссылки без счёта)' })
  @IsOptional()
  @IsString()
  packageId?: string;

  @ApiPropertyOptional({ description: 'Счёт: сумма, основание и заказчик берутся из него' })
  @IsOptional()
  @IsString()
  invoiceId?: string;

  @ApiPropertyOptional({ description: 'По умолчанию — сумма счёта' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  @Max(999_999_999.99)
  amount?: number;

  @ApiPropertyOptional({ description: 'За что платит заказчик. По умолчанию — основание счёта' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  purpose?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  customerName?: string;

  @ApiPropertyOptional({
    description: 'Срок действия ссылки, дней (по умолчанию 30, не более 180)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(180)
  expiresInDays?: number;

  /** QR-коды карточки исполнителя, если менеджер выбрал их в интерфейсе. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(2)
  @ValidateNested({ each: true })
  @Type(() => PaymentLinkQrDto)
  paymentQrs?: PaymentLinkQrDto[];
}

export class PaymentLinksQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  packageId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  invoiceId?: string;
}

export class ConfirmPaymentLinkDto {
  @ApiPropertyOptional({ description: 'Дата оплаты (по умолчанию — сегодня или дата «Я оплатил»)' })
  @IsOptional()
  @IsDateString()
  paymentDate?: string;

  @ApiPropertyOptional({ description: 'Форма оплаты для журнала (по умолчанию — по счёту)' })
  @IsOptional()
  @IsIn(Object.values(PaymentForm))
  paymentForm?: PaymentForm;

  @ApiPropertyOptional({
    description: 'Тип оплаты для журнала (по умолчанию — как у счёта или ADVANCE)',
  })
  @IsOptional()
  @IsIn(Object.values(PaymentType))
  paymentType?: PaymentType;
}

export class PublicNotifyPaymentLinkDto {
  @ApiPropertyOptional({ description: 'Имя того, кто оплатил (для менеджера)' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional({ description: 'Комментарий: как оплатил, когда, что-то важное' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  comment?: string;

  @ApiProperty({ description: 'Подтверждение: оплата совершена' })
  @IsBoolean()
  confirmed: boolean;
}
