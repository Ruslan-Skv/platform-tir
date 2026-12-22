import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class UpdateContactsPageDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  pageTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  introText?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;
}

export class ContactSalonManagerDto {
  @ApiProperty()
  @IsString()
  @MaxLength(200)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  phone?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  @MaxLength(200)
  email?: string | null;

  /** Чем занимается менеджер: задачи и вопросы, с которыми к нему обращаться */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  responsibilities?: string | null;

  @ApiPropertyOptional({ description: 'Фото менеджера (URL загруженного файла)' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  photoUrl?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

/** Режим работы тремя строками — как в подвале сайта */
export class WorkingHoursDto {
  @ApiPropertyOptional({ example: 'пн-пт: 11-19' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  weekdays?: string | null;

  @ApiPropertyOptional({ example: 'сб: 12-16' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  saturday?: string | null;

  @ApiPropertyOptional({ example: 'вс: выходной' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  sunday?: string | null;
}

/** Временный режим работы на период (отпуск, праздники) */
export class TemporaryWorkingHoursDto extends WorkingHoursDto {
  /** Повод: «Отпуск», «Праздничные дни» */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  title?: string | null;

  /** Первый день периода (ГГГГ-ММ-ДД, включительно); пусто — без ограничения */
  @ApiPropertyOptional({ example: '2027-01-01' })
  @IsOptional()
  @IsDateString({ strict: true })
  dateFrom?: string | null;

  /** Последний день периода (ГГГГ-ММ-ДД, включительно); пусто — бессрочно */
  @ApiPropertyOptional({ example: '2027-01-08' })
  @IsOptional()
  @IsDateString({ strict: true })
  dateTo?: string | null;
}

export class CreateContactSalonDto {
  @ApiProperty()
  @IsString()
  @MaxLength(200)
  name!: string;

  @ApiProperty()
  @IsString()
  address!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  phone?: string | null;

  /** Фото салона в порядке показа; первое — основное */
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  images?: string[];

  /** Устарело: одиночное фото салона. Читается, только если images не передан */
  @ApiPropertyOptional({ deprecated: true })
  @IsOptional()
  @IsString()
  imageUrl?: string | null;

  /** Стандартный режим работы салона; пустые строки — берётся общий режим из подвала */
  @ApiPropertyOptional({ type: WorkingHoursDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => WorkingHoursDto)
  workingHours?: WorkingHoursDto;

  /** Временные режимы работы на периоды; пустой массив — удалить все */
  @ApiPropertyOptional({ type: [TemporaryWorkingHoursDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TemporaryWorkingHoursDto)
  temporaryWorkingHours?: TemporaryWorkingHoursDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;

  @ApiPropertyOptional({ type: [ContactSalonManagerDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ContactSalonManagerDto)
  managers?: ContactSalonManagerDto[];
}
