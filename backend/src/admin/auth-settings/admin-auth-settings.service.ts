import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { UpdateAuthSettingsDto } from './dto/update-auth-settings.dto';

@Injectable()
export class AdminAuthSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async updateSettings(dto: UpdateAuthSettingsDto) {
    const hasSberToggle = typeof dto.sberAuthEnabled === 'boolean';
    const hasRequiredRoles = Array.isArray(dto.twoFactorRequiredRoles);
    if (!hasSberToggle && !hasRequiredRoles) {
      throw new BadRequestException('Нет полей для обновления');
    }

    // Роли без повторов; порядок сохраняется
    const requiredRoles = hasRequiredRoles ? Array.from(new Set(dto.twoFactorRequiredRoles)) : null;
    return this.prisma.authSettings.upsert({
      where: { id: 'main' },
      update: {
        ...(hasSberToggle ? { sberAuthEnabled: dto.sberAuthEnabled } : {}),
        ...(requiredRoles ? { twoFactorRequiredRoles: { set: requiredRoles } } : {}),
      },
      create: {
        id: 'main',
        sberAuthEnabled: dto.sberAuthEnabled ?? true,
        ...(requiredRoles ? { twoFactorRequiredRoles: requiredRoles } : {}),
      },
    });
  }
}
