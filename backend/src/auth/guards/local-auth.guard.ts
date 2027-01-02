import { ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AuthLoginMethod } from '@prisma/client';
import type { Request } from 'express';
import { AccountDisabledException } from '../auth.service';
import { LoginAuditService, LoginFailureReason } from '../login-audit/login-audit.service';

type LoginRequest = Request & { body?: { email?: unknown } };

/**
 * Вход по email и паролю. Неудачные попытки пишет в журнал входов
 * (неверный пароль или отключённая учётная запись).
 */
@Injectable()
export class LocalAuthGuard extends AuthGuard('local') {
  constructor(private readonly loginAudit: LoginAuditService) {
    super();
  }

  // Сигнатура Passport — с any: err/info приходят из стратегии
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handleRequest<TUser = any>(err: any, user: any, _info: any, context: ExecutionContext): TUser {
    if (user) return user;

    const request = context.switchToHttp().getRequest<LoginRequest>();
    const email = typeof request.body?.email === 'string' ? request.body.email : null;
    const disabled = err instanceof AccountDisabledException;
    // Журнал не должен задерживать отказ во входе; record сам гасит ошибки записи
    void this.loginAudit.record(request, {
      method: AuthLoginMethod.PASSWORD,
      success: false,
      email,
      failureReason: disabled
        ? LoginFailureReason.ACCOUNT_DISABLED
        : LoginFailureReason.INVALID_CREDENTIALS,
    });
    if (disabled) throw err;
    throw new UnauthorizedException('Неверный email или пароль');
  }
}
