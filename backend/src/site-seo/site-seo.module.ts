import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AdminSiteSeoController, SiteSeoController } from './site-seo.controller';
import { SiteSeoService } from './site-seo.service';

@Module({
  imports: [DatabaseModule],
  controllers: [SiteSeoController, AdminSiteSeoController],
  providers: [SiteSeoService],
  exports: [SiteSeoService],
})
export class SiteSeoModule {}
