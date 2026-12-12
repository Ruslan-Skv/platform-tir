import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

import { MOBILE_NAV_MAX_LIST_ITEMS, type MobileNavVariant } from '../mobile-nav.constants';

export class MobileNavItemRefDto {
  @ApiProperty({
    description: 'nav — кнопка-ссылка на пункт меню, system — служебная кнопка',
    enum: ['nav', 'system'],
  })
  @IsIn(['nav', 'system'])
  kind: 'nav' | 'system';

  @ApiPropertyOptional({ description: 'id пункта меню (для kind = nav)' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  navigationItemId?: string;

  @ApiPropertyOptional({ description: 'код служебной кнопки (для kind = system)', nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  systemCode?: string;

  @ApiPropertyOptional({
    description:
      'Своя подпись на мобильном (только kind = nav). Пусто или null — название пункта меню',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  label?: string | null;

  @ApiPropertyOptional({
    description:
      'Иконка (только kind = nav): имя heroicons или URL. Пусто или null — иконка по умолчанию',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  icon?: string | null;
}

export class SaveMobileNavLayoutDto {
  @ApiProperty({
    type: [MobileNavItemRefDto],
    description:
      'Кнопки нижней панели по порядку: не больше 5 при варианте bottom-more, 6 при header-burger',
  })
  @IsArray()
  @ArrayMaxSize(MOBILE_NAV_MAX_LIST_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => MobileNavItemRefDto)
  bottom: MobileNavItemRefDto[];

  @ApiProperty({ type: [MobileNavItemRefDto], description: 'Кнопки блока «Прочее» по порядку' })
  @IsArray()
  @ArrayMaxSize(MOBILE_NAV_MAX_LIST_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => MobileNavItemRefDto)
  more: MobileNavItemRefDto[];

  @ApiPropertyOptional({
    description:
      'Вариант меню: bottom-more — «Прочее» кнопкой в нижней панели, header-burger — бургером в шапке. Не передан — остаётся прежним',
    enum: ['bottom-more', 'header-burger'],
  })
  @IsOptional()
  @IsIn(['bottom-more', 'header-burger'])
  variant?: MobileNavVariant;
}
