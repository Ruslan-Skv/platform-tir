import { ContractDocumentPackageKind } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class SetWorkOrderMarkupByKindDto {
  @IsEnum(ContractDocumentPackageKind)
  kind: ContractDocumentPackageKind;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  windowsWorkOrderMarkupPercent: number;

  /** Стоимость одного угла в заказ-наряде потолков, ₽ (только CEILINGS); null — сбросить. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  ceilingsWorkOrderCornerPrice?: number | null;

  /**
   * С какого дня действуют наценка и цена угла: «ГГГГ-ММ-ДД», только сегодняшний или будущий.
   * Не задан — с момента сохранения. Договоры, подписанные раньше, остаются по прежним значениям.
   */
  @IsOptional()
  @IsString()
  @MaxLength(10)
  applyFromDate?: string;
}
