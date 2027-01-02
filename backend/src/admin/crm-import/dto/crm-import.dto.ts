import { IsOptional, IsString } from 'class-validator';

export type ParsedApplyOptions = {
  /** Номера строк для импорта; пусто — все без ошибок. */
  rows?: number[];
  /** Клиенты: что делать с уже существующей карточкой. */
  existingCustomers?: 'update' | 'skip';
  /** Замеры/договоры: создавать карточку клиента, если телефон не найден. */
  createCustomers?: boolean;
  /** Замеры: менеджер, если в строке не указан или не найден. */
  defaultManagerId?: string | null;
};

export class CrmImportRunsQueryDto {
  @IsOptional()
  @IsString()
  limit?: string;
}

/** Опции применения из query-параметра `options` (JSON); неверный формат — ошибка → BadRequest. */
export function parseApplyOptions(raw: string | undefined): ParsedApplyOptions {
  if (!raw?.trim()) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Параметр options должен быть JSON');
  }
  const options = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>;
  const rows = Array.isArray(options.rows)
    ? options.rows.map(Number).filter((n) => Number.isInteger(n) && n > 0)
    : undefined;
  return {
    ...(rows && rows.length > 0 && { rows }),
    ...(options.existingCustomers === 'skip' && { existingCustomers: 'skip' as const }),
    ...(options.createCustomers === false && { createCustomers: false }),
    ...(typeof options.defaultManagerId === 'string' && options.defaultManagerId.trim()
      ? { defaultManagerId: options.defaultManagerId.trim() }
      : {}),
  };
}
