import { IsOptional, IsString, Matches } from 'class-validator';

/** Пункт с иконкой в шапке раздела («Бесплатный замер», «Гарантия до 15 лет» и т.п.). */
export class HeroNoteItemDto {
  /** Имя иконки из общего справочника (serviceCatalogIconMap на фронтенде); null — иконка по умолчанию */
  @IsString()
  @IsOptional()
  icon?: string | null;

  // MinLength не подходит: строка из пробелов длиннее одного символа
  @IsString()
  @Matches(/\S/, { message: 'Текст пункта обязателен' })
  text: string;
}
