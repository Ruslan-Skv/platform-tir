import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, Matches, MaxLength, ValidateIf } from 'class-validator';

export const SITE_SEO_MAX_LENGTH = {
  metaTitle: 120,
  metaDescription: 300,
} as const;

/** undefined — поле не меняется; null, пустая строка и одни пробелы не принимаются. */
const isProvided = (_: unknown, value: unknown) => value !== undefined;

export class UpdateSiteSeoDto {
  @ApiPropertyOptional({
    description: 'Title главной страницы — заголовок в результатах поиска и во вкладке браузера',
    maxLength: SITE_SEO_MAX_LENGTH.metaTitle,
  })
  @ValidateIf(isProvided)
  @IsString({ message: 'Заголовок должен быть строкой' })
  @Matches(/\S/, { message: 'Заголовок не может быть пустым' })
  @MaxLength(SITE_SEO_MAX_LENGTH.metaTitle, {
    message: 'Заголовок длиннее $constraint1 символов',
  })
  metaTitle?: string;

  @ApiPropertyOptional({
    description: 'Description главной страницы — текст под заголовком в результатах поиска',
    maxLength: SITE_SEO_MAX_LENGTH.metaDescription,
  })
  @ValidateIf(isProvided)
  @IsString({ message: 'Описание должно быть строкой' })
  @Matches(/\S/, { message: 'Описание не может быть пустым' })
  @MaxLength(SITE_SEO_MAX_LENGTH.metaDescription, {
    message: 'Описание длиннее $constraint1 символов',
  })
  metaDescription?: string;
}
