import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class SignContractDocumentDto {
  @IsString()
  @MinLength(6)
  @MaxLength(6)
  otpCode!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  signedName!: string;

  @IsBoolean()
  consent!: boolean;

  /** Комментарий заказчика при подписании (например, замечания к приёмке). */
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  comment?: string;
}

export class RejectContractDocumentDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;
}
