import { Injectable, NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuthSettingsService } from '../../auth/auth-settings.service';
import {
  LOGIN_EVENT_RETENTION_DAYS,
  LoginAuditService,
  LoginEventsListParams,
} from '../../auth/login-audit/login-audit.service';
import { TwoFactorService } from '../../auth/two-factor/two-factor.service';
import { LoginEventsQueryDto } from './dto/login-events-query.dto';

/** Страница «Безопасность» в настройках авторизации: обязательность 2FA, состояние сотрудников, журнал входов. */
@Injectable()
export class AdminAuthSecurityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authSettings: AuthSettingsService,
    private readonly twoFactor: TwoFactorService,
    private readonly loginAudit: LoginAuditService,
  ) {}

  /** Роли, для которых 2FA обязательна, и состояние 2FA по сотрудникам с доступом к админке. */
  async getSecurityState() {
    const [settings, users] = await Promise.all([
      this.authSettings.getSettings(),
      this.twoFactor.listUserStates(),
    ]);
    return {
      twoFactorRequiredRoles: settings.twoFactorRequiredRoles,
      roles: Object.values(UserRole),
      users,
      loginEventRetentionDays: LOGIN_EVENT_RETENTION_DAYS,
    };
  }

  listLoginEvents(query: LoginEventsQueryDto) {
    const params: LoginEventsListParams = {
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 50,
      search: query.search ?? null,
      success: query.success === undefined ? null : query.success === 'true',
      method: query.method ?? null,
      userId: query.userId ?? null,
      from: query.from ? new Date(query.from) : null,
      to: query.to ? new Date(query.to) : null,
    };
    return this.loginAudit.list(params);
  }

  /** Сброс 2FA сотрудника (потерян телефон). Сессии сотрудника отзываются — нужно войти заново. */
  async resetTwoFactor(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });
    if (!user) throw new NotFoundException('Пользователь не найден');
    const result = await this.twoFactor.resetByAdmin(user.id);
    return { userId: user.id, ...result };
  }
}
