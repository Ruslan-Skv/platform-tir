import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { CompanyProfileController } from './company-profile.controller';
import { CompanyProfileAdminController } from './company-profile-admin.controller';
import { CompanyProfileService } from './company-profile.service';

@Module({
  imports: [DatabaseModule],
  controllers: [CompanyProfileController, CompanyProfileAdminController],
  providers: [CompanyProfileService],
  exports: [CompanyProfileService],
})
export class CompanyProfileModule {}
