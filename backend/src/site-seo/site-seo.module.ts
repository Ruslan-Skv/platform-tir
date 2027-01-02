import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { CompanyProfileModule } from '../company-profile/company-profile.module';
import { AdminSiteSeoController, SiteSeoController } from './site-seo.controller';
import { SiteSeoService } from './site-seo.service';

@Module({
  imports: [DatabaseModule, CompanyProfileModule],
  controllers: [SiteSeoController, AdminSiteSeoController],
  providers: [SiteSeoService],
  exports: [SiteSeoService],
})
export class SiteSeoModule {}
