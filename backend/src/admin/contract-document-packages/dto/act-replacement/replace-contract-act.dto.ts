import { IsString, Matches } from 'class-validator';

export class ReplaceContractActDto {
  /** Дата подписания верного акта, ГГГГ-ММ-ДД (как у `<input type="date">`). */
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Укажите дату акта' })
  signedAt: string;
}
