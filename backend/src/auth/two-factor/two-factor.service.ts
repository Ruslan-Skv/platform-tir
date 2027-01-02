import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AuthLoginMethod,
  AuthTwoFactorChallenge,
  AuthTwoFactorChallengeKind,
  UserRole,
} from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { hashOpaqueToken, generateOpaqueRefreshToken } from '../password-crypto';
import { AuthSettingsService } from '../auth-settings.service';
import { LoginFailureReason } from '../login-audit/login-audit.service';
import { TwoFactorCryptoService } from './two-factor-crypto.service';
import {
  buildOtpauthUri,
  formatBackupCode,
  generateBackupCodes,
  generateTotpSecret,
  hashBackupCode,
  normalizeBackupCode,
  verifyTotpCode,
} from './two-factor-totp.util';

/** Код нужно ввести: 5 минут после пароля. */
const VERIFY_CHALLENGE_TTL_MS = 5 * 60_000;
/** Настроить 2FA при первом входе: 15 минут — успеть установить приложение. */
const ENROLL_CHALLENGE_TTL_MS = 15 * 60_000;
const MAX_CHALLENGE_ATTEMPTS = 5;
/** Неиспользованные заявки старше суток убираются ежесуточной уборкой. */
const CHALLENGE_RETENTION_HOURS = 24;

const FAILURE_MESSAGES: Record<LoginFailureReason, string> = {
  [LoginFailureReason.INVALID_CREDENTIALS]: 'Неверный email или пароль',
  [LoginFailureReason.ACCOUNT_DISABLED]: 'Учётная запись отключена',
  [LoginFailureReason.OAUTH_ERROR]: 'Не удалось войти через внешний сервис',
  [LoginFailureReason.TWO_FACTOR_INVALID_CODE]:
    'Неверный код. Проверьте код в приложении-аутентификаторе или введите резервный код.',
  [LoginFailureReason.TWO_FACTOR_EXPIRED]: 'Время подтверждения истекло. Войдите заново.',
  [LoginFailureReason.TWO_FACTOR_TOO_MANY_ATTEMPTS]:
    'Слишком много неверных попыток. Войдите заново.',
  [LoginFailureReason.TWO_FACTOR_NOT_CONFIGURED]:
    'Двухфакторная аутентификация не настроена. Войдите заново.',
};

/** Ошибка шага 2FA: в ответе есть reason — интерфейс решает, показывать ошибку или вернуть к входу. */
export class TwoFactorFlowError extends UnauthorizedException {
  constructor(readonly reason: LoginFailureReason) {
    super({ message: FAILURE_MESSAGES[reason], reason });
  }
}

export type TakeChallengeResult =
  | { ok: true; challenge: AuthTwoFactorChallenge }
  | { ok: false; reason: LoginFailureReason; challenge: AuthTwoFactorChallenge | null };

export type TwoFactorStatus = {
  enabled: boolean;
  /** Настройка начата (секрет сформирован), но не подтверждена кодом */
  setupPending: boolean;
  backupCodesRemaining: number;
  enabledAt: Date | null;
  /** Роль пользователя в списке обязательных — без 2FA вход невозможен */
  requiredForRole: boolean;
};

export type TwoFactorSetupInfo = {
  /** otpauth:// URI для QR-кода */
  otpauthUri: string;
  /** Секрет для ручного ввода в приложение */
  manualKey: string;
  accountName: string;
  issuer: string;
};

export type TwoFactorUserState = {
  userId: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  role: UserRole;
  enabled: boolean;
  setupPending: boolean;
  enabledAt: Date | null;
  lastUsedAt: Date | null;
  backupCodesRemaining: number;
  requiredForRole: boolean;
};

@Injectable()
export class TwoFactorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: TwoFactorCryptoService,
    private readonly authSettings: AuthSettingsService,
    private readonly config: ConfigService,
  ) {}

  /** Что нужно от пользователя на этом входе: VERIFY — ввести код, ENROLL — настроить 2FA, null — ничего. */
  async resolveLoginRequirement(
    userId: string,
    role: string,
  ): Promise<AuthTwoFactorChallengeKind | null> {
    const row = await this.prisma.userTwoFactor.findUnique({ where: { userId } });
    if (row?.enabledAt) return AuthTwoFactorChallengeKind.VERIFY;
    const requiredRoles = await this.authSettings.getTwoFactorRequiredRoles();
    return requiredRoles.includes(role) ? AuthTwoFactorChallengeKind.ENROLL : null;
  }

  async getStatus(userId: string, role: string): Promise<TwoFactorStatus> {
    const [row, requiredRoles] = await Promise.all([
      this.prisma.userTwoFactor.findUnique({ where: { userId } }),
      this.authSettings.getTwoFactorRequiredRoles(),
    ]);
    const requiredForRole = requiredRoles.includes(role);
    if (!row) {
      return {
        enabled: false,
        setupPending: false,
        backupCodesRemaining: 0,
        enabledAt: null,
        requiredForRole,
      };
    }
    return {
      enabled: row.enabledAt !== null,
      setupPending: row.enabledAt === null,
      backupCodesRemaining: row.backupCodes.length,
      enabledAt: row.enabledAt,
      requiredForRole,
    };
  }

  /** Новая заявка на вход: предыдущие активные заявки пользователя закрываются. Возвращает токен для клиента. */
  async createChallenge(
    userId: string,
    kind: AuthTwoFactorChallengeKind,
    loginMethod: AuthLoginMethod,
    now = new Date(),
  ): Promise<string> {
    const raw = generateOpaqueRefreshToken();
    const ttlMs =
      kind === AuthTwoFactorChallengeKind.ENROLL
        ? ENROLL_CHALLENGE_TTL_MS
        : VERIFY_CHALLENGE_TTL_MS;
    await this.prisma.$transaction([
      this.prisma.authTwoFactorChallenge.updateMany({
        where: { userId, consumedAt: null },
        data: { consumedAt: now },
      }),
      this.prisma.authTwoFactorChallenge.create({
        data: {
          userId,
          kind,
          loginMethod,
          tokenHash: hashOpaqueToken(raw),
          expiresAt: new Date(now.getTime() + ttlMs),
        },
      }),
    ]);
    return raw;
  }

  /**
   * Проверяет заявку ожидаемого типа. Просроченная и исчерпавшая попытки закрывается.
   * Не выбрасывает исключение: вызывающий код показывает причину и пишет её в журнал входов.
   */
  async takeChallenge(
    challengeToken: string,
    expectedKind: AuthTwoFactorChallengeKind,
    now = new Date(),
  ): Promise<TakeChallengeResult> {
    const row = await this.prisma.authTwoFactorChallenge.findUnique({
      where: { tokenHash: hashOpaqueToken(challengeToken) },
    });
    if (!row || row.kind !== expectedKind) {
      return { ok: false, reason: LoginFailureReason.TWO_FACTOR_EXPIRED, challenge: null };
    }
    // Заявка, исчерпавшая попытки, закрывается при пятом неверном коде: следующая попытка
    // получает «слишком много попыток», а не «истекла»
    if (row.attempts >= MAX_CHALLENGE_ATTEMPTS) {
      if (!row.consumedAt) await this.consumeChallenge(row.id);
      return {
        ok: false,
        reason: LoginFailureReason.TWO_FACTOR_TOO_MANY_ATTEMPTS,
        challenge: row,
      };
    }
    // Закрыта (заявка выполнена или заменена новой) либо истекла по времени — удаляется уборкой
    if (row.consumedAt || row.expiresAt <= now) {
      return { ok: false, reason: LoginFailureReason.TWO_FACTOR_EXPIRED, challenge: row };
    }
    return { ok: true, challenge: row };
  }

  /** Неверный код: увеличивает счётчик попыток; после лимита заявка закрывается. */
  async registerFailedAttempt(challengeId: string): Promise<void> {
    await this.prisma.authTwoFactorChallenge.update({
      where: { id: challengeId },
      data: { attempts: { increment: 1 } },
    });
    const fresh = await this.prisma.authTwoFactorChallenge.findUnique({
      where: { id: challengeId },
    });
    if (fresh && fresh.attempts >= MAX_CHALLENGE_ATTEMPTS) {
      await this.consumeChallenge(challengeId);
    }
  }

  consumeChallenge(id: string): Promise<unknown> {
    return this.prisma.authTwoFactorChallenge.updateMany({
      where: { id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
  }

  /** Начало настройки: формирует новый секрет. 2FA считается включённой только после подтверждения кодом. */
  async beginSetup(userId: string): Promise<TwoFactorSetupInfo> {
    const existing = await this.prisma.userTwoFactor.findUnique({ where: { userId } });
    if (existing?.enabledAt) {
      throw new ConflictException('Двухфакторная аутентификация уже включена');
    }
    const secret = generateTotpSecret();
    const encrypted = this.crypto.encrypt(secret);
    await this.prisma.userTwoFactor.upsert({
      where: { userId },
      update: { secret: encrypted, lastUsedStep: 0, backupCodes: { set: [] }, enabledAt: null },
      create: { userId, secret: encrypted },
    });
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    return this.buildSetupInfo(secret, user?.email ?? userId);
  }

  /** Подтверждает настройку кодом из приложения: включает 2FA и выдаёт резервные коды (показываются один раз). */
  async confirmSetup(userId: string, code: string): Promise<string[]> {
    const row = await this.prisma.userTwoFactor.findUnique({ where: { userId } });
    if (!row)
      throw new BadRequestException('Сначала начните настройку двухфакторной аутентификации');
    if (row.enabledAt) throw new ConflictException('Двухфакторная аутентификация уже включена');
    const step = this.verifyAppCode(row.secret, code, 0);
    if (step === null) throw new TwoFactorFlowError(LoginFailureReason.TWO_FACTOR_INVALID_CODE);

    const backupCodes = generateBackupCodes();
    await this.prisma.userTwoFactor.update({
      where: { userId },
      data: {
        enabledAt: new Date(),
        lastUsedStep: step,
        lastUsedAt: new Date(),
        backupCodes: backupCodes.map((code) => hashBackupCode(code)),
      },
    });
    return backupCodes.map(formatBackupCode);
  }

  /**
   * Проверяет код при входе: 6 цифр — код приложения, 10 символов — резервный.
   * Использование кода атомарно: один код — одно применение, даже при параллельных запросах.
   */
  async consumeCodeForLogin(userId: string, code: string): Promise<{ viaBackupCode: boolean }> {
    const row = await this.prisma.userTwoFactor.findUnique({ where: { userId } });
    if (!row?.enabledAt) throw new TwoFactorFlowError(LoginFailureReason.TWO_FACTOR_NOT_CONFIGURED);

    const step = this.verifyAppCode(row.secret, code, row.lastUsedStep);
    if (step !== null) {
      const accepted = await this.prisma.$executeRaw`
        UPDATE "user_two_factor"
        SET "lastUsedStep" = ${step}, "lastUsedAt" = NOW()
        WHERE "id" = ${row.id} AND "lastUsedStep" < ${step}
      `;
      if (accepted === 1) return { viaBackupCode: false };
    }

    const normalized = normalizeBackupCode(code);
    if (!normalized) throw new TwoFactorFlowError(LoginFailureReason.TWO_FACTOR_INVALID_CODE);
    const hash = hashBackupCode(normalized);
    const consumed = await this.prisma.$executeRaw`
      UPDATE "user_two_factor"
      SET "backupCodes" = array_remove("backupCodes", ${hash}::text), "lastUsedAt" = NOW()
      WHERE "id" = ${row.id} AND ${hash}::text = ANY("backupCodes")
    `;
    if (consumed === 1) return { viaBackupCode: true };
    throw new TwoFactorFlowError(LoginFailureReason.TWO_FACTOR_INVALID_CODE);
  }

  /** Отключает 2FA после подтверждения любым действующим кодом. */
  async disable(userId: string, code: string): Promise<void> {
    await this.consumeCodeForLogin(userId, code);
    await this.prisma.userTwoFactor.deleteMany({ where: { userId } });
  }

  /** Новый комплект резервных кодов взамен старых — после подтверждения кодом. */
  async regenerateBackupCodes(userId: string, code: string): Promise<string[]> {
    await this.consumeCodeForLogin(userId, code);
    const backupCodes = generateBackupCodes();
    await this.prisma.userTwoFactor.update({
      where: { userId },
      data: { backupCodes: backupCodes.map((item) => hashBackupCode(item)) },
    });
    return backupCodes.map(formatBackupCode);
  }

  /** Сброс 2FA сотрудника (потерян телефон): супер-администратор. Все сессии пользователя отзываются. */
  async resetByAdmin(userId: string): Promise<{ wasEnabled: boolean }> {
    const row = await this.prisma.userTwoFactor.findUnique({ where: { userId } });
    if (!row) return { wasEnabled: false };
    await this.prisma.$transaction([
      this.prisma.userTwoFactor.deleteMany({ where: { userId } }),
      this.prisma.userRefreshToken.deleteMany({ where: { userId } }),
    ]);
    return { wasEnabled: row.enabledAt !== null };
  }

  /** Состояние 2FA по сотрудникам для страницы безопасности. */
  async listUserStates(): Promise<TwoFactorUserState[]> {
    const requiredRoles = new Set(await this.authSettings.getTwoFactorRequiredRoles());
    const users = await this.prisma.user.findMany({
      where: { isGuest: false, role: { notIn: [UserRole.USER, UserRole.GUEST] } },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        isActive: true,
        twoFactor: true,
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { email: 'asc' }],
    });
    return users.map((user) => ({
      userId: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      enabled: !!user.twoFactor?.enabledAt,
      setupPending: !!user.twoFactor && user.twoFactor.enabledAt === null,
      enabledAt: user.twoFactor?.enabledAt ?? null,
      lastUsedAt: user.twoFactor?.lastUsedAt ?? null,
      backupCodesRemaining: user.twoFactor?.backupCodes.length ?? 0,
      requiredForRole: requiredRoles.has(user.role),
    }));
  }

  /** Удаляет закрытые и просроченные заявки старше суток; возвращает число удалённых записей. */
  async sweepChallenges(now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - CHALLENGE_RETENTION_HOURS * 60 * 60_000);
    const result = await this.prisma.authTwoFactorChallenge.deleteMany({
      where: { OR: [{ consumedAt: { lt: cutoff } }, { expiresAt: { lt: cutoff } }] },
    });
    return result.count;
  }

  private verifyAppCode(encryptedSecret: string, code: string, afterStep: number): number | null {
    const secret = this.crypto.decrypt(encryptedSecret);
    if (!secret) return null;
    return verifyTotpCode(secret, code, afterStep);
  }

  private buildSetupInfo(secret: string, accountName: string): TwoFactorSetupInfo {
    const issuer = this.resolveIssuer();
    return {
      otpauthUri: buildOtpauthUri(secret, accountName, issuer),
      manualKey: secret.replace(/(.{4})/g, '$1 ').trim(),
      accountName,
      issuer,
    };
  }

  /** Название в приложении-аутентификаторе: TWO_FACTOR_ISSUER, иначе домен сайта. */
  private resolveIssuer(): string {
    const explicit = this.config.get<string>('TWO_FACTOR_ISSUER')?.trim();
    if (explicit) return explicit;
    const siteUrl = this.config.get<string>('SITE_URL') ?? '';
    try {
      return new URL(siteUrl).host || 'Платформа';
    } catch {
      return 'Платформа';
    }
  }
}
