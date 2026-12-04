import { IsString, IsOptional, IsObject, MinLength } from 'class-validator';

export class UpdatePhotoDto {
  @IsString()
  @IsOptional()
  projectId?: string;

  @IsString()
  @IsOptional()
  @MinLength(1, { message: 'URL изображения не может быть пустым' })
  imageUrl?: string;

  @IsOptional()
  @IsString()
  originalImageUrl?: string;

  /** Параметры кадра в шаблоне; передаётся как есть, структуру ведёт фронтенд */
  @IsOptional()
  @IsObject()
  framing?: Record<string, unknown>;

  @IsOptional()
  sortOrder?: number;
}
