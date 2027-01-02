import { Module } from '@nestjs/common';
import { AdminAuthSecurityService } from './admin-auth-security.service';
import { AdminAuthSettingsController } from './admin-auth-settings.controller';
import { AdminAuthSettingsService } from './admin-auth-settings.service';
import { AuthModule } from '../../auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [AdminAuthSettingsController],
  providers: [AdminAuthSettingsService, AdminAuthSecurityService],
})
export class AdminAuthSettingsModule {}
