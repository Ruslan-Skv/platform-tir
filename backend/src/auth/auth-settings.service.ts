import { Injectable, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

/**
 * 2FA по умолчанию никому не обязательна: вход работает как прежде. Супер-администратор
 * при желании включает обязательность по ролям в «Настройки → Авторизация и безопасность».
 * Пользователь, который настроил 2FA сам, всегда подтверждает вход кодом.
 */
export const DEFAULT_TWO_FACTOR_REQUIRED_ROLES: string[] = [];

@Injectable()
export class AuthSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Настройки авторизации; пока строки нет в БД — дефолты (всё включено) */
  async getSettings() {
    const settings = await this.prisma.authSettings.findUnique({
      where: { id: 'main' },
    });
    if (!settings) {
      return {
        id: 'main',
        sberAuthEnabled: true,
        twoFactorRequiredRoles: DEFAULT_TWO_FACTOR_REQUIRED_ROLES,
        updatedAt: null,
      };
    }
    return settings;
  }

  /** Публичное подмножество настроек (для страницы входа) */
  async getPublicSettings() {
    const settings = await this.prisma.authSettings.findUnique({
      where: { id: 'main' },
      select: { sberAuthEnabled: true },
    });
    return { sberAuthEnabled: settings?.sberAuthEnabled ?? true };
  }

  /** Роли, для которых вход без двухфакторной аутентификации невозможен. */
  async getTwoFactorRequiredRoles(): Promise<string[]> {
    const settings = await this.prisma.authSettings.findUnique({
      where: { id: 'main' },
      select: { twoFactorRequiredRoles: true },
    });
    return settings?.twoFactorRequiredRoles ?? DEFAULT_TWO_FACTOR_REQUIRED_ROLES;
  }

  /** Проверка перед запуском входа через Сбер ID */
  async assertSberAuthEnabled() {
    const { sberAuthEnabled } = await this.getPublicSettings();
    if (!sberAuthEnabled) {
      throw new ForbiddenException('Вход через Сбер ID отключён администратором');
    }
  }
}
