import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { InstanceModulesAdminController } from './instance-modules-admin.controller';
import { InstanceModulesService } from './instance-modules.service';

@Module({
  imports: [DatabaseModule],
  controllers: [InstanceModulesAdminController],
  providers: [InstanceModulesService],
  exports: [InstanceModulesService],
})
export class InstanceModulesModule {}
