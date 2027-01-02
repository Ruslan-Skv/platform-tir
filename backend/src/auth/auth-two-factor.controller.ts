import { Controller, Get, Post, Body, UseGuards, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import {
  AuthLoginMethod,
  AuthTwoFactorChallenge,
  AuthTwoFactorChallengeKind,
} from '@prisma/client';
import type { Request, Response } from 'express';
import { OriginGuard } from '../common/guards/origin.guard';
import type { RequestWithUser } from '../common/types/request-with-user.types';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RefreshCookieService } from './refresh-cookie.service';
import { LoginAuditService } from './login-audit/login-audit.service';
import { TwoFactorFlowError, TwoFactorService } from './two-factor/two-factor.service';
import {
  TwoFactorChallengeCodeDto,
  TwoFactorChallengeDto,
  TwoFactorCodeDto,
} from './dto/two-factor.dto';

type AuthenticatedRequest = Request & { user: RequestWithUser['user'] };

@ApiTags('auth')
@Controller('auth/2fa')
export class AuthTwoFactorController {
  constructor(
    private readonly authService: AuthService,
    private readonly twoFactor: TwoFactorService,
    private readonly refreshCookie: RefreshCookieService,
    private readonly loginAudit: LoginAuditService,
  ) {}

  // ---------- Шаг входа: по токену заявки, сессии ещё нет ----------

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseGuards(OriginGuard)
  @Post('verify')
  @ApiOperation({ summary: 'Подтвердить вход кодом 2FA (код приложения или резервный)' })
  async verify(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: TwoFactorChallengeCodeDto,
  ) {
    const challenge = await this.takeChallengeOrThrow(
      req,
      dto.challengeToken,
      AuthTwoFactorChallengeKind.VERIFY,
    );

    let viaBackupCode: boolean;
    try {
      ({ viaBackupCode } = await this.twoFactor.consumeCodeForLogin(challenge.userId, dto.code));
    } catch (error) {
      await this.failChallenge(req, challenge, error);
      throw error;
    }

    const data = await this.authService.completeTwoFactorLogin(challenge, req);
    this.refreshCookie.attach(res, data.refresh_token);
    return { access_token: data.access_token, user: data.user, twoFactor: { viaBackupCode } };
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseGuards(OriginGuard)
  @Post('enrollment/start')
  @ApiOperation({
    summary: 'Начать настройку 2FA при входе (обязательна для роли): QR-код и секрет',
  })
  async startEnrollment(@Req() req: Request, @Body() dto: TwoFactorChallengeDto) {
    const challenge = await this.takeChallengeOrThrow(
      req,
      dto.challengeToken,
      AuthTwoFactorChallengeKind.ENROLL,
    );
    return this.twoFactor.beginSetup(challenge.userId);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseGuards(OriginGuard)
  @Post('enrollment/complete')
  @ApiOperation({
    summary:
      'Завершить настройку 2FA кодом из приложения и войти; резервные коды выдаются один раз',
  })
  async completeEnrollment(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: TwoFactorChallengeCodeDto,
  ) {
    const challenge = await this.takeChallengeOrThrow(
      req,
      dto.challengeToken,
      AuthTwoFactorChallengeKind.ENROLL,
    );

    let backupCodes: string[];
    try {
      backupCodes = await this.twoFactor.confirmSetup(challenge.userId, dto.code);
    } catch (error) {
      await this.failChallenge(req, challenge, error);
      throw error;
    }

    const data = await this.authService.completeTwoFactorLogin(challenge, req);
    this.refreshCookie.attach(res, data.refresh_token);
    return { access_token: data.access_token, user: data.user, backupCodes };
  }

  // ---------- Управление своей 2FA (в профиле) ----------

  @SkipThrottle()
  @UseGuards(JwtAuthGuard)
  @Get('status')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Состояние двухфакторной аутентификации текущего пользователя' })
  getStatus(@Req() req: AuthenticatedRequest) {
    return this.twoFactor.getStatus(req.user.id, req.user.role);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard, OriginGuard)
  @Post('setup')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Начать подключение 2FA: QR-код и секрет (не активно до подтверждения кодом)',
  })
  setup(@Req() req: AuthenticatedRequest) {
    return this.twoFactor.beginSetup(req.user.id);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard, OriginGuard)
  @Post('setup/confirm')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Подтвердить подключение кодом из приложения: включить 2FA и получить резервные коды',
  })
  async confirmSetup(@Req() req: AuthenticatedRequest, @Body() dto: TwoFactorCodeDto) {
    const backupCodes = await this.twoFactor.confirmSetup(req.user.id, dto.code);
    // Текущая сессия остаётся (сотрудник только что работал в ней), остальные устройства выходят
    await this.authService.revokeOtherRefreshTokensForUser(
      req.user.id,
      this.refreshCookie.read(req) ?? null,
    );
    return { backupCodes };
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard, OriginGuard)
  @Post('disable')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Отключить 2FA (нужен действующий код)' })
  async disable(@Req() req: AuthenticatedRequest, @Body() dto: TwoFactorCodeDto) {
    await this.twoFactor.disable(req.user.id, dto.code);
    return { ok: true };
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard, OriginGuard)
  @Post('backup-codes/regenerate')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Новый комплект резервных кодов (нужен действующий код); выдаётся один раз',
  })
  async regenerateBackupCodes(@Req() req: AuthenticatedRequest, @Body() dto: TwoFactorCodeDto) {
    const backupCodes = await this.twoFactor.regenerateBackupCodes(req.user.id, dto.code);
    return { backupCodes };
  }

  // ---------- helpers ----------

  /** Заявка не найдена, истекла или исчерпана: 401 с причиной и запись в журнал входов. */
  private async takeChallengeOrThrow(
    req: Request,
    challengeToken: string,
    kind: AuthTwoFactorChallengeKind,
  ): Promise<AuthTwoFactorChallenge> {
    const taken = await this.twoFactor.takeChallenge(challengeToken, kind);
    if (taken.ok) return taken.challenge;

    void this.loginAudit.record(req, {
      method: taken.challenge?.loginMethod ?? AuthLoginMethod.PASSWORD,
      success: false,
      userId: taken.challenge?.userId ?? null,
      failureReason: taken.reason,
      twoFactor: true,
    });
    throw new TwoFactorFlowError(taken.reason);
  }

  /** Неверный код на шаге входа: счётчик попыток и журнал. */
  private async failChallenge(
    req: Request,
    challenge: Pick<AuthTwoFactorChallenge, 'id' | 'userId' | 'loginMethod'>,
    error: unknown,
  ): Promise<void> {
    if (!(error instanceof TwoFactorFlowError)) return;
    await this.twoFactor.registerFailedAttempt(challenge.id);
    void this.loginAudit.record(req, {
      method: challenge.loginMethod,
      success: false,
      userId: challenge.userId,
      failureReason: error.reason,
      twoFactor: true,
    });
  }
}
