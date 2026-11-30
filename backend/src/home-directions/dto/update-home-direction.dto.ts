import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString } from 'class-validator';

/** Уровень пункта в дереве навигации, к которому привязана карточка направления. */
export type HomeDirectionNavLevel = 'item' | 'dropdown' | 'sub';

export class UpdateHomeDirectionDto {
  @ApiPropertyOptional({
    description: 'Привязка к разделу навигации: item | dropdown | sub; null — снять привязку',
    enum: ['item', 'dropdown', 'sub', null],
  })
  @IsOptional()
  @IsIn(['item', 'dropdown', 'sub', null] as (string | null)[])
  navLevel?: HomeDirectionNavLevel | null;

  @ApiPropertyOptional({ description: 'id пункта навигации выбранного уровня' })
  @IsOptional()
  @IsString()
  navId?: string | null;

  @ApiPropertyOptional({ description: 'Показывать реальное количество товаров раздела' })
  @IsOptional()
  @IsBoolean()
  showProductCount?: boolean;
}
