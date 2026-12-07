import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsObject, IsOptional, IsString, MinLength } from 'class-validator';

/** Все поля необязательные: меняется только то, что передано. */
export class UpdatePhotoTemplateDto {
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(1, { message: 'Название шаблона не может быть пустым' })
  name?: string;

  /** Структуру документа ведёт фронтенд (features/photo-template), бэкенд проверяет только базовую форму. */
  @IsOptional()
  @IsObject()
  document?: Record<string, unknown>;

  /** Доступен для вставки фото в «Наши работы» */
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;

  @IsOptional()
  @IsInt()
  sortOrder?: number;
}
