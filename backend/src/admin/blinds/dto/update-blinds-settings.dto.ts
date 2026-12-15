import {
  IsString,
  IsOptional,
  IsBoolean,
  IsInt,
  Min,
  Max,
  MinLength,
  IsArray,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { HeroNoteItemDto } from '../../../common/dto/hero-note.dto';

/** Вопрос-ответ блока FAQ на публичной странице. */
export class FaqItemDto {
  @IsString()
  @MinLength(1, { message: 'Вопрос обязателен' })
  question: string;

  @IsString()
  @MinLength(1, { message: 'Ответ обязателен' })
  answer: string;
}

/** Этап работы над заказом на публичной странице. */
export class StepItemDto {
  @IsString()
  @MinLength(1, { message: 'Название этапа обязательно' })
  title: string;

  @IsString()
  @MinLength(1, { message: 'Описание этапа обязательно' })
  description: string;
}

/** Карточка «заголовок + текст» (преимущества жалюзи на заказ). */
export class InfoCardItemDto {
  @IsString()
  @MinLength(1, { message: 'Заголовок обязателен' })
  title: string;

  @IsString()
  @MinLength(1, { message: 'Описание обязательно' })
  text: string;
}

/** Карточка ткани, материала или механизма внутри группы (Blackout, Алюминий, Электропривод и т.д.). */
export class MaterialItemDto {
  @IsString()
  @MinLength(1, { message: 'Название обязательно' })
  name: string;

  @IsString()
  @IsOptional()
  tagline?: string;

  @IsString()
  @MinLength(1, { message: 'Описание обязательно' })
  description: string;

  @IsString()
  @IsOptional()
  imageUrl?: string;

  /** Сильные стороны — список в карточке */
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  advantages?: string[];

  /** Значения параметров группы (строки таблицы сравнения) — по порядку params */
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  values?: string[];
}

/** Группа тканей, материалов или механизмов (ткани, ламели, управление, установка) с параметрами для таблицы сравнения. */
export class MaterialGroupDto {
  @IsString()
  @MinLength(1, { message: 'Название группы обязательно' })
  name: string;

  @IsString()
  @IsOptional()
  description?: string;

  /** Названия параметров — строки таблицы сравнения группы */
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  params?: string[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MaterialItemDto)
  items: MaterialItemDto[];
}

export class UpdateBlindsSettingsDto {
  @IsString()
  @IsOptional()
  title?: string;

  @IsString()
  @IsOptional()
  subtitle?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  heroImageUrl?: string;

  @IsString()
  @IsOptional()
  seoTitle?: string;

  @IsString()
  @IsOptional()
  seoDescription?: string;

  // Пункты с иконками в шапке страницы
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => HeroNoteItemDto)
  @IsOptional()
  heroNotes?: HeroNoteItemDto[] | null;

  // Преимущества жалюзи на заказ
  @IsBoolean()
  @IsOptional()
  advantagesShow?: boolean;

  @IsString()
  @IsOptional()
  advantagesTitle?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InfoCardItemDto)
  @IsOptional()
  advantages?: InfoCardItemDto[];

  // Таблица сравнения изделий (систем)
  @IsBoolean()
  @IsOptional()
  comparisonShow?: boolean;

  @IsString()
  @IsOptional()
  comparisonTitle?: string;

  @IsString()
  @IsOptional()
  comparisonNote?: string;

  @IsBoolean()
  @IsOptional()
  comparisonShowMount?: boolean;

  @IsBoolean()
  @IsOptional()
  comparisonShowMaterial?: boolean;

  @IsBoolean()
  @IsOptional()
  comparisonShowControl?: boolean;

  // Ткани, материалы и механизмы + таблицы сравнения по группам
  @IsBoolean()
  @IsOptional()
  materialsShow?: boolean;

  @IsString()
  @IsOptional()
  materialsTitle?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MaterialGroupDto)
  @IsOptional()
  materials?: MaterialGroupDto[];

  @IsBoolean()
  @IsOptional()
  materialsComparisonShow?: boolean;

  @IsString()
  @IsOptional()
  materialsComparisonNote?: string;

  // Этапы работы
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StepItemDto)
  @IsOptional()
  steps?: StepItemDto[];

  /// Показывать блок «Этапы работ» на странице
  @IsBoolean()
  @IsOptional()
  stepsShow?: boolean;

  // FAQ
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FaqItemDto)
  @IsOptional()
  faq?: FaqItemDto[];

  // CTA-блок «Поможем выбрать жалюзи»
  @IsString()
  @IsOptional()
  ctaTitle?: string;

  @IsString()
  @IsOptional()
  ctaText?: string;

  @IsString()
  @IsOptional()
  ctaBackgroundColor?: string;

  @IsString()
  @IsOptional()
  ctaBackgroundImage?: string;

  /** cover (заполнить с обрезкой) | contain (вписать) | tile (замостить) */
  @IsString()
  @IsOptional()
  ctaBackgroundFit?: string;

  @IsInt()
  @Min(0)
  @Max(100)
  @IsOptional()
  ctaBackgroundImageOpacity?: number;

  @IsString()
  @IsOptional()
  ctaTextColor?: string;

  @IsBoolean()
  @IsOptional()
  ctaShowButtons?: boolean;
}
