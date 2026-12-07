import { Transform } from 'class-transformer';
import { IsObject, IsString, MinLength } from 'class-validator';

export class CreatePhotoTemplateDto {
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(1, { message: 'Название шаблона не может быть пустым' })
  name: string;

  /** Структуру документа ведёт фронтенд (features/photo-template), бэкенд проверяет только базовую форму. */
  @IsObject()
  document: Record<string, unknown>;
}
