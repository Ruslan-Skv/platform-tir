import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { CompanyProfileModule } from '../company-profile/company-profile.module';
import { MissionAdminController, MissionPublicController } from './mission.controller';
import { MissionService } from './mission.service';

@Module({
  imports: [DatabaseModule, CompanyProfileModule],
  controllers: [MissionPublicController, MissionAdminController],
  providers: [MissionService],
  exports: [MissionService],
})
export class MissionModule {}
