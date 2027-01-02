import { IsDateString, IsOptional, IsString } from 'class-validator';

export class ConvertLeadToMeasurementDto {
  /** Дата заявки замера; по умолчанию — сегодня. */
  @IsOptional()
  @IsDateString()
  receptionDate?: string;

  /** Направление замера (id из справочника). */
  @IsOptional()
  @IsString()
  directionId?: string;

  /** Менеджер замера; по умолчанию — тот, кто создал замер из заявки. */
  @IsOptional()
  @IsString()
  managerId?: string;
}
