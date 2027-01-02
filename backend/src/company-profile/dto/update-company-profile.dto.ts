import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';

const URL_MAX = 500;

export class UpdateCompanyProfileDto {
  @ApiPropertyOptional({ description: 'Полное название компании' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional({ description: 'Короткое название (логотип, PWA)' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  shortName?: string;

  @ApiPropertyOptional({ description: 'Город присутствия' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;

  @ApiPropertyOptional({ description: 'Контактный телефон' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string;

  @ApiPropertyOptional({ description: 'Контактный email; пустая строка очищает поле' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @ApiPropertyOptional({
    description: 'Домен сайта (с протоколом или без); пустая строка — брать из SITE_URL',
  })
  @IsOptional()
  @IsString()
  @MaxLength(253)
  domain?: string;

  @ApiPropertyOptional({ description: 'Логотип (светлая тема), /uploads/...' })
  @IsOptional()
  @IsString()
  @MaxLength(URL_MAX)
  logoUrl?: string;

  @ApiPropertyOptional({ description: 'Логотип (тёмная тема), /uploads/...' })
  @IsOptional()
  @IsString()
  @MaxLength(URL_MAX)
  logoDarkUrl?: string;

  @ApiPropertyOptional({ description: 'Иконка PWA 192×192, /uploads/...' })
  @IsOptional()
  @IsString()
  @MaxLength(URL_MAX)
  icon192Url?: string;

  @ApiPropertyOptional({ description: 'Иконка PWA 512×512, /uploads/...' })
  @IsOptional()
  @IsString()
  @MaxLength(URL_MAX)
  icon512Url?: string;

  @ApiPropertyOptional({ description: 'Фавикон (ICO, PNG или SVG), /uploads/...' })
  @IsOptional()
  @IsString()
  @MaxLength(URL_MAX)
  faviconUrl?: string;

  @ApiPropertyOptional({
    description: 'Изображение для соцсетей (Open Graph), 1200×630, /uploads/...',
  })
  @IsOptional()
  @IsString()
  @MaxLength(URL_MAX)
  ogImageUrl?: string;

  @ApiPropertyOptional({
    description: 'Номер счётчика Яндекс.Метрики (только цифры); пусто — счётчик не подключается',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Matches(/^\d{1,10}$/)
  @MaxLength(10)
  yandexMetrikaCounterId?: string;
}
