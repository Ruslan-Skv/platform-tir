import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

/** Статус ведомости (производный от статусов строк). Удалённые ведомости — в корзине, не в списке. */
export const INSTALLER_ADVANCE_SHEET_STATUSES = ['PENDING', 'QUESTION', 'PAID'] as const;

export type InstallerAdvanceSheetStatusFilter = (typeof INSTALLER_ADVANCE_SHEET_STATUSES)[number];

export class QueryInstallerAdvanceSheetsDto {
  /** PENDING — есть невыплатанные строки; QUESTION — есть вопросы; PAID — всё выдано. */
  @IsOptional()
  @IsIn(INSTALLER_ADVANCE_SHEET_STATUSES)
  status?: InstallerAdvanceSheetStatusFilter;

  /** true — ведомости, где есть невыплаченные строки (ожидает или вопрос). */
  @IsOptional()
  @IsBoolean()
  unpaid?: boolean;

  /**
   * Направления договоров в строках ведомости через запятую: одно («REPAIR» —
   * план-график ремонта) или несколько («WINDOWS,DOORS,CEILINGS,BLINDS» — график ОДПЖ).
   */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  packageKind?: string;

  /** Мастер из справочника «Мастера (монтажники)». */
  @IsOptional()
  @IsString()
  installerId?: string;

  /** Период по дате создания ведомости. */
  @IsOptional()
  @IsString()
  dateFrom?: string;

  @IsOptional()
  @IsString()
  dateTo?: string;

  /** Поиск: № ведомости, мастер, № договора, заказчик. */
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}
