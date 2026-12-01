import { IsOptional, IsString, Matches } from 'class-validator';

/** Даты периодов в запросах — «ГГГГ-ММ-ДД»; null — без границы («с начала учёта» / «бессрочно»). */
export const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Общая часть периодов настроек з/п: id существующего периода и границы действия. */
export class SalaryPeriodDatesDto {
  /** id существующего периода (обновление); без id создаётся новый период. */
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @Matches(ISO_DATE_PATTERN, { message: 'Дата начала должна быть в формате ГГГГ-ММ-ДД' })
  dateFrom?: string | null;

  @IsOptional()
  @Matches(ISO_DATE_PATTERN, { message: 'Дата окончания должна быть в формате ГГГГ-ММ-ДД' })
  dateTo?: string | null;
}
