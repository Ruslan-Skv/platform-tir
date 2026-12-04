import { IsObject } from 'class-validator';

/** Структуру конфига шаблона ведёт фронтенд (features/photo-template), бэкенд проверяет только базовую форму. */
export class UpdatePhotoTemplateDto {
  @IsObject()
  config: Record<string, unknown>;
}
