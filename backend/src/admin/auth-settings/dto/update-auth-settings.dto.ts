import { ApiPropertyOptional } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { IsArray, IsBoolean, IsIn, IsOptional } from 'class-validator';

const USER_ROLE_VALUES = Object.values(UserRole);

export class UpdateAuthSettingsDto {
  @ApiPropertyOptional({ description: 'Разрешить вход через Сбер ID' })
  @IsOptional()
  @IsBoolean()
  sberAuthEnabled?: boolean;

  @ApiPropertyOptional({
    description: 'Роли, для которых 2FA обязательна (при первом входе предлагается настроить)',
    enum: USER_ROLE_VALUES,
    isArray: true,
    example: ['SUPER_ADMIN', 'ADMIN'],
  })
  @IsOptional()
  @IsArray()
  @IsIn(USER_ROLE_VALUES, {
    each: true,
    message: 'Недопустимая роль в списке обязательных для 2FA',
  })
  twoFactorRequiredRoles?: UserRole[];
}
