import {
  Injectable,
  ConflictException,
  BadRequestException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as crypto from 'crypto';
import { AuthLoginMethod, AuthTwoFactorChallenge, User } from '@prisma/client';
import type { Request } from 'express';
import { PrismaService } from '../database/prisma.service';
import { UsersService } from '../users/users.service';
import { PasswordResetMailService } from './password-reset-mail.service';
import { parseDurationToMs } from './auth-duration.util';
import {
  generateOpaqueRefreshToken,
  hashOpaqueToken,
  hashPassword,
  verifyPassword,
} from './password-crypto';
import { LoginAuditService, LoginFailureReason } from './login-audit/login-audit.service';
import { TwoFactorService } from './two-factor/two-factor.service';

type UserWithoutPassword = Omit<User, 'password'>;
type UserPayload = {
  id: string;
  email: string;
  role: string;
  firstName?: string | null;
  lastName?: string | null;
  jobTitle?: string | null;
  avatar?: string | null;
  phone?: string | null;
};

export type AuthTokensResponse = {
  access_token: string;
  refresh_token: string;
  user: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
    jobTitle: string | null;
    role: string;
    avatar: string | null;
    phone: string | null;
  };
};

/** Пароль (или OAuth) принят, но сессия не выдана: нужно подтвердить или настроить 2FA. */
export type TwoFactorRequiredResponse = {
  twoFactorRequired: true;
  challengeToken: string;
  /** true — 2FA обязательна для роли, но ещё не настроена: пользователь проходит настройку при входе */
  enrollment: boolean;
};

export type LoginOutcome = AuthTokensResponse | TwoFactorRequiredResponse;

export type LoginOptions = {
  method?: AuthLoginMethod;
  /** Для журнала входов (IP и User-Agent) */
  request?: Pick<Request, 'ip' | 'headers'>;
};

/** Пароль верный, но учётная запись отключена администратором. */
export class AccountDisabledException extends UnauthorizedException {
  constructor() {
    super({ message: 'Учётная запись отключена', reason: LoginFailureReason.ACCOUNT_DISABLED });
  }
}

@Injectable()
export class AuthService {
  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
    private prisma: PrismaService,
    private config: ConfigService,
    private passwordResetMail: PasswordResetMailService,
    private twoFactor: TwoFactorService,
    private loginAudit: LoginAuditService,
  ) {}

  async validateUser(email: string, password: string): Promise<UserWithoutPassword | null> {
    const user = await this.usersService.findByEmail(email);
    if (!user) return null;
    if ((user as { isGuest?: boolean }).isGuest) return null;
    if (!(await verifyPassword(password, user.password))) return null;
    // Проверка после пароля: неверный пароль к отключённой учётной записи не раскрывает её состояние
    if (!user.isActive) throw new AccountDisabledException();
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { password: _password, ...result } = user;
    return result;
  }

  private getAccessExpiresIn(): import('ms').StringValue {
    const value = this.config.get<string>('JWT_ACCESS_EXPIRES_IN') || '15m';
    return value as import('ms').StringValue;
  }

  private getRefreshExpiresMs(): number {
    const raw = this.config.get<string>('JWT_REFRESH_EXPIRES_IN') || '30d';
    return parseDurationToMs(raw, 30 * 86_400_000);
  }

  private async persistNewRefresh(userId: string): Promise<string> {
    const raw = generateOpaqueRefreshToken();
    const expiresAt = new Date(Date.now() + this.getRefreshExpiresMs());
    await this.prisma.userRefreshToken.create({
      data: {
        userId,
        tokenHash: hashOpaqueToken(raw),
        expiresAt,
      },
    });
    return raw;
  }

  private buildUserBlock(user: UserPayload): AuthTokensResponse['user'] {
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName ?? null,
      lastName: user.lastName ?? null,
      jobTitle: user.jobTitle ?? null,
      role: user.role,
      avatar: user.avatar ?? null,
      phone: user.phone ?? null,
    };
  }

  private async issueTokens(user: UserPayload): Promise<AuthTokensResponse> {
    const payload = { email: user.email, sub: user.id, role: user.role };
    const access_token = this.jwtService.sign(payload, {
      expiresIn: this.getAccessExpiresIn(),
    });
    const refresh_token = await this.persistNewRefresh(user.id);
    return {
      access_token,
      refresh_token,
      user: this.buildUserBlock(user),
    };
  }

  /**
   * Выдаёт сессию или — если включена (либо обязательна для роли) двухфакторная аутентификация —
   * промежуточную заявку: сессия выдаётся только после кода из приложения.
   */
  async login(user: UserPayload, options: LoginOptions = {}): Promise<LoginOutcome> {
    const method = options.method ?? AuthLoginMethod.PASSWORD;
    const requirement = await this.twoFactor.resolveLoginRequirement(user.id, user.role);
    if (requirement) {
      const challengeToken = await this.twoFactor.createChallenge(user.id, requirement, method);
      return {
        twoFactorRequired: true,
        challengeToken,
        enrollment: requirement === 'ENROLL',
      };
    }

    const tokens = await this.issueTokens(user);
    await this.loginAudit.record(options.request, {
      method,
      success: true,
      userId: user.id,
      email: user.email,
    });
    return tokens;
  }

  /** Шаг 2FA пройден: выдаёт сессию и закрывает заявку. */
  async completeTwoFactorLogin(
    challenge: AuthTwoFactorChallenge,
    request?: Pick<Request, 'ip' | 'headers'>,
  ): Promise<AuthTokensResponse> {
    const user = await this.prisma.user.findUnique({ where: { id: challenge.userId } });
    if (!user || !user.isActive || user.isGuest) {
      await this.twoFactor.consumeChallenge(challenge.id);
      throw new UnauthorizedException('Сессия недействительна. Войдите снова.');
    }

    // Заявка закрывается до выдачи сессии: повторный запрос с тем же токеном не пройдёт
    await this.twoFactor.consumeChallenge(challenge.id);
    const tokens = await this.issueTokens({
      id: user.id,
      email: user.email,
      role: user.role,
      firstName: user.firstName,
      lastName: user.lastName,
      jobTitle: user.jobTitle ?? null,
      avatar: user.avatar ?? null,
      phone: user.phone ?? null,
    });
    await this.loginAudit.record(request, {
      method: challenge.loginMethod,
      success: true,
      userId: user.id,
      email: user.email,
      twoFactor: true,
    });
    return tokens;
  }

  async refreshTokens(refreshTokenRaw: string): Promise<AuthTokensResponse> {
    const tokenHash = hashOpaqueToken(refreshTokenRaw);
    const row = await this.prisma.userRefreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    if (!row || row.revokedAt || new Date() > row.expiresAt) {
      throw new UnauthorizedException('Сессия недействительна или истекла. Войдите снова.');
    }
    const u = row.user;
    if (!u.isActive || (u as { isGuest?: boolean }).isGuest) {
      throw new UnauthorizedException('Сессия недействительна. Войдите снова.');
    }

    await this.prisma.userRefreshToken.delete({ where: { id: row.id } });

    const payload = { email: u.email, sub: u.id, role: u.role };
    const access_token = this.jwtService.sign(payload, {
      expiresIn: this.getAccessExpiresIn(),
    });
    const refresh_token = await this.persistNewRefresh(u.id);
    const loginUser: UserPayload = {
      id: u.id,
      email: u.email,
      role: u.role,
      firstName: u.firstName,
      lastName: u.lastName,
      jobTitle: u.jobTitle ?? null,
      avatar: u.avatar ?? null,
      phone: u.phone ?? null,
    };
    return {
      access_token,
      refresh_token,
      user: this.buildUserBlock(loginUser),
    };
  }

  /** Отзыв одной сессии по refresh (выход). Идемпотентно. */
  async revokeRefreshToken(refreshTokenRaw: string): Promise<void> {
    const tokenHash = hashOpaqueToken(refreshTokenRaw);
    await this.prisma.userRefreshToken.deleteMany({ where: { tokenHash } });
  }

  /** Все устройства (смена пароля, сброс). */
  async revokeAllRefreshTokensForUser(userId: string): Promise<void> {
    await this.prisma.userRefreshToken.deleteMany({ where: { userId } });
  }

  /** Все устройства, кроме текущей сессии (подключение 2FA из профиля). */
  async revokeOtherRefreshTokensForUser(
    userId: string,
    currentRefreshTokenRaw: string | null,
  ): Promise<void> {
    await this.prisma.userRefreshToken.deleteMany({
      where: {
        userId,
        ...(currentRefreshTokenRaw
          ? { tokenHash: { not: hashOpaqueToken(currentRefreshTokenRaw) } }
          : {}),
      },
    });
  }

  async register(
    email: string,
    password: string,
    firstName?: string,
    lastName?: string,
    request?: Pick<Request, 'ip' | 'headers'>,
  ) {
    const normalizedEmail = email.trim().toLowerCase();
    const completed = await this.usersService.completeGuestRegistration(
      normalizedEmail,
      password,
      firstName,
      lastName,
    );
    const options: LoginOptions = { method: AuthLoginMethod.REGISTER, request };
    if (completed) {
      return this.login(
        {
          id: completed.id,
          email: completed.email,
          role: completed.role,
          firstName: completed.firstName,
          lastName: completed.lastName,
          avatar: completed.avatar ?? null,
        },
        options,
      );
    }
    const existing = await this.usersService.findByEmail(normalizedEmail);
    if (existing && !(existing as { isGuest?: boolean }).isGuest) {
      throw new ConflictException('Пользователь с таким email уже зарегистрирован');
    }
    const user = await this.usersService.create({
      email: normalizedEmail,
      password,
      firstName,
      lastName,
    });
    return this.login(
      {
        id: user.id,
        email: user.email,
        role: user.role,
        firstName: user.firstName,
        lastName: user.lastName,
        avatar: null,
      },
      options,
    );
  }

  /** Запрос восстановления пароля. Отправляет письмо, если пользователь найден. Всегда возвращает успех (безопасность). */
  async requestPasswordReset(email: string): Promise<{ ok: boolean }> {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.usersService.findByEmail(normalizedEmail);
    if (!user) return { ok: true };
    if ((user as { isGuest?: boolean }).isGuest) return { ok: true };

    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

    await this.prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        token: hashOpaqueToken(token),
        expiresAt,
      },
    });

    const siteUrl = this.config.get<string>('SITE_URL', 'http://localhost:3000');
    const resetUrl = `${siteUrl.replace(/\/$/, '')}/reset-password?token=${token}`;

    const sent = await this.passwordResetMail.sendPasswordResetEmail(normalizedEmail, resetUrl);
    if (!sent) {
      console.warn(
        'AuthService.requestPasswordReset: письмо не отправлено (проверьте SMTP и логи выше)',
      );
    }
    return { ok: true };
  }

  /** Сброс пароля по токену из письма. */
  async resetPassword(token: string, newPassword: string): Promise<{ ok: boolean }> {
    const record = await this.prisma.passwordResetToken.findUnique({
      where: { token: hashOpaqueToken(token) },
      include: { user: true },
    });

    if (!record) {
      throw new BadRequestException('Недействительная или просроченная ссылка');
    }
    if (record.usedAt) {
      throw new BadRequestException('Ссылка уже была использована. Запросите новую.');
    }
    if (new Date() > record.expiresAt) {
      throw new BadRequestException('Ссылка истекла. Запросите восстановление пароля заново.');
    }

    const hashedPassword = await hashPassword(newPassword);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: record.userId },
        data: { password: hashedPassword },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
    ]);

    await this.revokeAllRefreshTokensForUser(record.userId);

    return { ok: true };
  }
}
