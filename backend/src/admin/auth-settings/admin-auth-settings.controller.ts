import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { AuthSettingsService } from '../../auth/auth-settings.service';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AdminAuthSecurityService } from './admin-auth-security.service';
import { AdminAuthSettingsService } from './admin-auth-settings.service';
import { LoginEventsQueryDto } from './dto/login-events-query.dto';
import { UpdateAuthSettingsDto } from './dto/update-auth-settings.dto';

@ApiTags('admin/auth-settings')
@Controller('admin/auth-settings')
@SkipThrottle()
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class AdminAuthSettingsController {
  constructor(
    private readonly authSettings: AuthSettingsService,
    private readonly adminAuthSettings: AdminAuthSettingsService,
    private readonly security: AdminAuthSecurityService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Получить настройки авторизации' })
  getSettings() {
    return this.authSettings.getSettings();
  }

  @Patch()
  @ApiOperation({ summary: 'Обновить настройки авторизации' })
  updateSettings(@Body() dto: UpdateAuthSettingsDto) {
    return this.adminAuthSettings.updateSettings(dto);
  }

  // ---------- Безопасность: только супер-администратор (журнал содержит IP, сброс 2FA открывает вход) ----------

  @Get('security')
  @UseGuards(RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Обязательность 2FA по ролям и состояние 2FA сотрудников' })
  getSecurityState() {
    return this.security.getSecurityState();
  }

  @Get('login-events')
  @UseGuards(RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Журнал попыток входа (пароль, регистрация, OAuth, 2FA)' })
  listLoginEvents(@Query() query: LoginEventsQueryDto) {
    return this.security.listLoginEvents(query);
  }

  @Post('users/:userId/two-factor/reset')
  @UseGuards(RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({
    summary: 'Сбросить 2FA сотрудника (потерян телефон); сессии сотрудника отзываются',
  })
  resetTwoFactor(@Param('userId') userId: string) {
    return this.security.resetTwoFactor(userId);
  }
}
