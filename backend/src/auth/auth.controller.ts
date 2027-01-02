import {
  Controller,
  Post,
  Body,
  UseGuards,
  Request,
  Get,
  Res,
  Req,
  UnauthorizedException,
  HttpException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { AuthLoginMethod } from '@prisma/client';
import type { Request as ExpressRequest, Response } from 'express';
import { OriginGuard } from '../common/guards/origin.guard';
import { AuthService, type LoginOutcome } from './auth.service';
import { LocalAuthGuard } from './guards/local-auth.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { YandexCallbackDto } from './dto/yandex-callback.dto';
import { YandexAuthService } from './yandex-auth.service';
import { SberCallbackDto } from './dto/sber-callback.dto';
import { SberAuthService } from './sber-auth.service';
import { AuthSettingsService } from './auth-settings.service';
import { RefreshCookieService } from './refresh-cookie.service';
import { LoginAuditService, LoginFailureReason } from './login-audit/login-audit.service';
import type { RequestWithUser } from '../common/types/request-with-user.types';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly yandexAuthService: YandexAuthService,
    private readonly sberAuthService: SberAuthService,
    private readonly authSettings: AuthSettingsService,
    private readonly refreshCookie: RefreshCookieService,
    private readonly loginAudit: LoginAuditService,
  ) {}

  @SkipThrottle()
  @Get('settings')
  @ApiOperation({ summary: 'Настройки авторизации (публичный, для страницы входа)' })
  getAuthSettings() {
    return this.authSettings.getPublicSettings();
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseGuards(OriginGuard, LocalAuthGuard)
  @Post('login')
  @ApiOperation({
    summary: 'Вход в систему (refresh в httpOnly cookie; при 2FA — промежуточная заявка)',
  })
  async login(
    @Request() req: RequestWithUser,
    @Res({ passthrough: true }) res: Response,
    @Body() loginDto: LoginDto,
  ) {
    void loginDto; // ValidationPipe; аутентификация по email/паролю — в LocalAuthGuard
    const outcome = await this.authService.login(req.user, {
      method: AuthLoginMethod.PASSWORD,
      request: req,
    });
    return this.finishLogin(res, outcome);
  }

  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @UseGuards(OriginGuard)
  @Post('register')
  @ApiOperation({ summary: 'Регистрация (refresh в httpOnly cookie)' })
  async register(
    @Req() req: ExpressRequest,
    @Res({ passthrough: true }) res: Response,
    @Body() registerDto: RegisterDto,
  ) {
    const outcome = await this.authService.register(
      registerDto.email,
      registerDto.password,
      registerDto.firstName,
      registerDto.lastName,
      req,
    );
    return this.finishLogin(res, outcome);
  }

  @SkipThrottle()
  @UseGuards(JwtAuthGuard)
  @Get('profile')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Получить профиль текущего пользователя' })
  getProfile(@Request() req: RequestWithUser) {
    return req.user;
  }

  @SkipThrottle()
  @UseGuards(OriginGuard)
  @Post('refresh')
  @ApiOperation({ summary: 'Обновить access по refresh из httpOnly cookie' })
  async refresh(@Req() req: ExpressRequest, @Res({ passthrough: true }) res: Response) {
    const raw = this.refreshCookie.read(req);
    if (!raw) {
      this.refreshCookie.clear(res);
      throw new UnauthorizedException('Нет сессии. Войдите снова.');
    }
    try {
      const data = await this.authService.refreshTokens(raw);
      this.refreshCookie.attach(res, data.refresh_token);
      return { access_token: data.access_token, user: data.user };
    } catch (e) {
      // Не сбрасываем cookie: параллельный refresh в другой вкладке мог уже выдать новый rt,
      // а ответ с clearCookie затрёт валидную сессию.
      throw e;
    }
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseGuards(OriginGuard)
  @Post('logout')
  @ApiOperation({ summary: 'Выход: отозвать refresh и очистить cookie' })
  async logout(@Req() req: ExpressRequest, @Res({ passthrough: true }) res: Response) {
    const raw = this.refreshCookie.read(req);
    if (raw) {
      await this.authService.revokeRefreshToken(raw);
    }
    this.refreshCookie.clear(res);
    return { ok: true };
  }

  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @UseGuards(OriginGuard)
  @Post('forgot-password')
  @ApiOperation({ summary: 'Запрос восстановления пароля' })
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.requestPasswordReset(dto.email);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseGuards(OriginGuard)
  @Post('reset-password')
  @ApiOperation({ summary: 'Сброс пароля по токену из письма' })
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto.token, dto.newPassword);
  }

  @UseGuards(OriginGuard)
  @Get('yandex')
  @ApiOperation({ summary: 'URL для авторизации через Яндекс ID' })
  getYandexAuthUrl(@Res({ passthrough: true }) res: Response) {
    return this.yandexAuthService.getAuthorizationUrl(res);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseGuards(OriginGuard)
  @Post('yandex/callback')
  @ApiOperation({
    summary: 'Обмен кода Яндекс на JWT (refresh в cookie; при 2FA — промежуточная заявка)',
  })
  async yandexCallback(
    @Req() req: ExpressRequest,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: YandexCallbackDto,
  ) {
    const outcome = await this.runOAuth(req, AuthLoginMethod.YANDEX, () =>
      this.yandexAuthService.exchangeCodeForUser(dto.code, req, res),
    );
    return this.finishLogin(res, outcome);
  }

  @UseGuards(OriginGuard)
  @Get('sber')
  @ApiOperation({ summary: 'URL для авторизации через Сбер ID' })
  getSberAuthUrl(@Res({ passthrough: true }) res: Response) {
    return this.sberAuthService.getAuthorizationUrl(res);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseGuards(OriginGuard)
  @Post('sber/callback')
  @ApiOperation({
    summary: 'Обмен кода Сбер ID на JWT (refresh в cookie; при 2FA — промежуточная заявка)',
  })
  async sberCallback(
    @Req() req: ExpressRequest,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: SberCallbackDto,
  ) {
    const outcome = await this.runOAuth(req, AuthLoginMethod.SBER, () =>
      this.sberAuthService.exchangeCodeForUser(dto.code, req, res),
    );
    return this.finishLogin(res, outcome);
  }

  /** Сессия — с refresh-cookie; заявка 2FA — без cookie, клиент показывает шаг подтверждения. */
  private finishLogin(res: Response, outcome: LoginOutcome) {
    if ('twoFactorRequired' in outcome) return outcome;
    this.refreshCookie.attach(res, outcome.refresh_token);
    return { access_token: outcome.access_token, user: outcome.user };
  }

  /** Отказ провайдера OAuth (код не принят, сервис не настроен) попадает в журнал попыток входа. */
  private async runOAuth(
    req: ExpressRequest,
    method: AuthLoginMethod,
    exchange: () => Promise<LoginOutcome>,
  ): Promise<LoginOutcome> {
    try {
      return await exchange();
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() < 500) {
        void this.loginAudit.record(req, {
          method,
          success: false,
          failureReason: LoginFailureReason.OAUTH_ERROR,
        });
      }
      throw error;
    }
  }
}
