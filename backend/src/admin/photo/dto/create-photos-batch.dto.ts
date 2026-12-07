import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsObject,
  IsOptional,
  IsString,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class CreatePhotoBatchItemDto {
  @IsString()
  @MinLength(1, { message: 'URL изображения обязателен' })
  imageUrl: string;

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
}

export class CreatePhotosBatchDto {
  @IsString()
  @MinLength(1, { message: 'ID проекта обязателен' })
  projectId: string;

  /** Прежний формат — только URL; остался для совместимости */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  imageUrls?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1, { message: 'Список фото не может быть пустым' })
  @ValidateNested({ each: true })
  @Type(() => CreatePhotoBatchItemDto)
  photos?: CreatePhotoBatchItemDto[];
}
