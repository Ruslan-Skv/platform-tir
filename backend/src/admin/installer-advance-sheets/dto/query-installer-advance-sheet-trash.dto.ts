import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

/** Корзина ведомостей авансов: поиск, страница и размер страницы. */
export class QueryInstallerAdvanceSheetTrashDto {
  /** Поиск: № ведомости, мастер, № договора, заказчик. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number;

  /** Записей на странице (1–100, по умолчанию 20). */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
