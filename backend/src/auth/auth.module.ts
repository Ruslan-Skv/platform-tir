import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { OriginGuard } from '../common/guards/origin.guard';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { AuthTwoFactorController } from './auth-two-factor.controller';
import { JwtStrategy } from './strategies/jwt.strategy';
import { LocalStrategy } from './strategies/local.strategy';
import { UsersModule } from '../users/users.module';
import { PasswordResetMailService } from './password-reset-mail.service';
import { YandexAuthService } from './yandex-auth.service';
import { SberAuthService } from './sber-auth.service';
import { AuthSettingsService } from './auth-settings.service';
import { RefreshCookieService } from './refresh-cookie.service';
import { LoginAuditService } from './login-audit/login-audit.service';
import { AuthSecuritySweepService } from './login-audit/auth-security-sweep.service';
import { TwoFactorCryptoService } from './two-factor/two-factor-crypto.service';
import { TwoFactorService } from './two-factor/two-factor.service';

@Module({
  imports: [
    UsersModule,
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        secret: configService.getOrThrow<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: (configService.get<string>('JWT_ACCESS_EXPIRES_IN') ||
            '15m') as import('ms').StringValue,
        },
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [AuthController, AuthTwoFactorController],
  providers: [
    AuthService,
    PasswordResetMailService,
    YandexAuthService,
    SberAuthService,
    AuthSettingsService,
    RefreshCookieService,
    JwtStrategy,
    LocalStrategy,
    OriginGuard,
    LoginAuditService,
    AuthSecuritySweepService,
    TwoFactorCryptoService,
    TwoFactorService,
  ],
  exports: [AuthService, AuthSettingsService, TwoFactorService, LoginAuditService],
})
export class AuthModule {}
