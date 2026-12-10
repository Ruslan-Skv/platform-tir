import { IsString, IsOptional, MinLength, IsBoolean, IsInt, IsArray } from 'class-validator';
import { ProductCharacteristicItemDto } from './create-furniture-product.dto';

export class UpdateFurnitureProductDto {
  @IsString()
  @IsOptional()
  categoryId?: string;

  @IsString()
  @MinLength(1, { message: 'Название изделия обязательно' })
  @IsOptional()
  name?: string;

  @IsString()
  @MinLength(1, { message: 'Slug обязателен' })
  @IsOptional()
  slug?: string;

  @IsString()
  @IsOptional()
  tagline?: string;

  @IsString()
  @MinLength(1, { message: 'Описание обязательно' })
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  imageUrl?: string;

  /** Видео об изделии (Rutube/YouTube/VK или прямой файл) */
  @IsString()
  @IsOptional()
  videoUrl?: string;

  /** Конфигурация: «Прямая», «Угловая», «П-образная», «Встроенная», «Корпусная» */
  @IsString()
  @IsOptional()
  configuration?: string;

  @IsArray()
  @IsOptional()
  characteristics?: ProductCharacteristicItemDto[];

  @IsArray()
  @IsOptional()
  advantages?: string[];

  @IsString()
  @IsOptional()
  badge?: string;

  @IsInt()
  @IsOptional()
  sortOrder?: number;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
