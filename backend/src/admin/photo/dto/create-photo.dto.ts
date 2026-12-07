import { IsObject, IsString, IsOptional, MinLength } from 'class-validator';

export class CreatePhotoDto {
  @IsString()
  @MinLength(1, { message: 'ID проекта обязателен' })
  projectId: string;

  @IsString()
  @MinLength(1, { message: 'URL изображения обязателен' })
  imageUrl: string;

  /** Оригинал снимка — для повторной подгонки кадра; заполняется у фото в рамке шаблона */
  @IsOptional()
  @IsString()
  originalImageUrl?: string;

  /** Параметры кадра в шаблоне; передаётся как есть, структуру ведёт фронтенд */
  @IsOptional()
  @IsObject()
  framing?: Record<string, unknown>;

  /** Шаблон, в который вставлено фото; пусто у фото без рамки */
  @IsOptional()
  @IsString()
  templateId?: string;

  @IsOptional()
  sortOrder?: number;
}
