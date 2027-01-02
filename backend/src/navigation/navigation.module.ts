import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { InstanceModulesModule } from '../instance-modules/instance-modules.module';
import { NavigationService } from './navigation.service';
import { NavigationController, AdminNavigationController } from './navigation.controller';
import { AdminMobileNavController, MobileNavController } from './mobile-nav.controller';
import { MobileNavService } from './mobile-nav.service';

@Module({
  imports: [DatabaseModule, InstanceModulesModule],
  controllers: [
    NavigationController,
    AdminNavigationController,
    MobileNavController,
    AdminMobileNavController,
  ],
  providers: [NavigationService, MobileNavService],
  exports: [NavigationService],
})
export class NavigationModule {}
