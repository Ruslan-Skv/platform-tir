import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsString, Max, Min, MinLength } from 'class-validator';

export class CreatePhotoTemplateFontDto {
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(1, { message: 'Название семейства шрифта не может быть пустым' })
  family: string;

  @IsInt()
  @Min(100)
  @Max(900)
  weight: number;

  @IsIn(['normal', 'italic'])
  style: 'normal' | 'italic';

  /** Путь к файлу, полученный от POST /admin/photo-template/assets */
  @IsString()
  @MinLength(1, { message: 'Файл шрифта не загружен' })
  url: string;

  @IsString()
  fileName: string;
}
