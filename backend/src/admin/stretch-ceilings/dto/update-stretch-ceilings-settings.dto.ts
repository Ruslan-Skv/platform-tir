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

/** Карточка «заголовок + текст» (преимущества, конструкции, световые решения). */
export class InfoCardItemDto {
  @IsString()
  @MinLength(1, { message: 'Заголовок обязателен' })
  title: string;

  @IsString()
  @MinLength(1, { message: 'Описание обязательно' })
  text: string;
}

/** Колонка таблицы сравнения: вид отделки потолка и его характеристики. */
export class ComparisonItemDto {
  @IsString()
  @MinLength(1, { message: 'Название вида отделки обязательно' })
  name: string;

  /** true — натяжной потолок (наш), false — альтернатива (ГКЛ, штукатурка и т.д.) */
  @IsBoolean()
  isStretch: boolean;

  @IsString()
  @IsOptional()
  installTime?: string;

  @IsString()
  @IsOptional()
  labor?: string;

  @IsString()
  @IsOptional()
  basePrep?: string;

  @IsString()
  @IsOptional()
  heightLoss?: string;

  @IsString()
  @IsOptional()
  moisture?: string;

  @IsString()
  @IsOptional()
  surface?: string;

  @IsString()
  @IsOptional()
  communications?: string;

  @IsString()
  @IsOptional()
  repair?: string;

  @IsString()
  @IsOptional()
  lifespan?: string;

  /** Относительная стоимость: «Бюджетно», «Средне», «Дорого» — без абсолютных цен */
  @IsString()
  @IsOptional()
  costLevel?: string;
}

export class UpdateStretchCeilingsSettingsDto {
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

  // Преимущества натяжных потолков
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

  // Таблица сравнения с альтернативами
  @IsBoolean()
  @IsOptional()
  comparisonShow?: boolean;

  @IsString()
  @IsOptional()
  comparisonTitle?: string;

  @IsString()
  @IsOptional()
  comparisonNote?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ComparisonItemDto)
  @IsOptional()
  comparisonItems?: ComparisonItemDto[];

  // Конструкции и профильные системы
  @IsBoolean()
  @IsOptional()
  constructionsShow?: boolean;

  @IsString()
  @IsOptional()
  constructionsTitle?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InfoCardItemDto)
  @IsOptional()
  constructions?: InfoCardItemDto[];

  // Световые решения
  @IsBoolean()
  @IsOptional()
  lightingShow?: boolean;

  @IsString()
  @IsOptional()
  lightingTitle?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InfoCardItemDto)
  @IsOptional()
  lighting?: InfoCardItemDto[];

  // Калькулятор стоимости
  @IsBoolean()
  @IsOptional()
  calcShow?: boolean;

  @IsString()
  @IsOptional()
  calcTitle?: string;

  @IsString()
  @IsOptional()
  calcNote?: string;

  @IsInt()
  @Min(0)
  @IsOptional()
  calcPricePerMeterBaget?: number;

  @IsInt()
  @Min(0)
  @IsOptional()
  calcPricePerCorner?: number;

  @IsInt()
  @Min(0)
  @IsOptional()
  calcPricePerLight?: number;

  @IsInt()
  @Min(0)
  @IsOptional()
  calcPricePerPipe?: number;

  @IsInt()
  @Min(0)
  @IsOptional()
  calcLightOptionPrice?: number;

  @IsInt()
  @Min(0)
  @IsOptional()
  calcCorniceOptionPrice?: number;

  @IsInt()
  @Min(0)
  @IsOptional()
  calcMinOrder?: number;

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

  // CTA-блок «Поможем выбрать потолок»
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
