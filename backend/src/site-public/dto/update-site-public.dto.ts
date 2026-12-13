import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsIn, IsOptional, IsString, ValidateIf, ValidateNested } from 'class-validator';

export class RolesShowAdminLinkByDeviceDto {
  @ApiPropertyOptional({
    description:
      'Роли для кнопки «Админка» в шапке (десктоп, ширина > 768px). null = набор по умолчанию сервера.',
    type: [String],
    nullable: true,
  })
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsArray()
  @IsString({ each: true })
  desktop?: string[] | null;

  @ApiPropertyOptional({
    description:
      'Роли для кнопки в нижней мобильной навигации (≤768px). null = набор по умолчанию сервера.',
    type: [String],
    nullable: true,
  })
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsArray()
  @IsString({ each: true })
  mobile?: string[] | null;
}

export class UpdateSitePublicDto {
  @ApiPropertyOptional({
    description:
      'Устарело: один список ролей для обоих вариантов отображения. Предпочтительно rolesShowAdminLinkByDevice.',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  rolesShowAdminLink?: string[] | null;

  @ApiPropertyOptional({
    description:
      'Роли по устройствам. null — сбросить всё (как в БД Json null). Пустой массив для канала — не показывать кнопку ни одной роли на этом устройстве.',
    type: RolesShowAdminLinkByDeviceDto,
    nullable: true,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => RolesShowAdminLinkByDeviceDto)
  rolesShowAdminLinkByDevice?: RolesShowAdminLinkByDeviceDto | null;

  @ApiPropertyOptional({
    description:
      'Вариант шапки публичного сайта: classic (текущая) или sticky (липкая с трансформацией при прокрутке).',
    enum: ['classic', 'sticky'],
  })
  @IsOptional()
  @IsIn(['classic', 'sticky'])
  headerVariant?: 'classic' | 'sticky';

  @ApiPropertyOptional({
    description:
      'Вариант отображения меню на телефоне (≤768px): classic (шапка и нижнее меню сплошными полосами) или ' +
      'floating (при прокрутке — плавающие «пилюли» с матовым стеклом; поиск, «Назад» и «Записаться на замер» — ' +
      'кнопки-иконки под шапкой). Не зависит от headerVariant и mobileNavVariant.',
    enum: ['classic', 'floating'],
  })
  @IsOptional()
  @IsIn(['classic', 'floating'])
  mobileViewVariant?: 'classic' | 'floating';
}
