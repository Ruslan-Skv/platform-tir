import { ApiPropertyOptional } from '@nestjs/swagger';
import { AuthLoginMethod } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class LoginEventsQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 50, maximum: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  pageSize?: number = 50;

  @ApiPropertyOptional({ description: 'Поиск по email или id пользователя' })
  @IsOptional()
  @IsString()
  @MaxLength(254)
  search?: string;

  @ApiPropertyOptional({ enum: ['true', 'false'], description: 'Фильтр по результату' })
  @IsOptional()
  @IsIn(['true', 'false'])
  success?: 'true' | 'false';

  @ApiPropertyOptional({ enum: AuthLoginMethod })
  @IsOptional()
  @IsEnum(AuthLoginMethod)
  method?: AuthLoginMethod;

  @ApiPropertyOptional({ description: 'События одного пользователя' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  userId?: string;

  @ApiPropertyOptional({ description: 'С, ISO 8601' })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({ description: 'По, ISO 8601' })
  @IsOptional()
  @IsISO8601()
  to?: string;
}
