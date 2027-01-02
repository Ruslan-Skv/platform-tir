import { Module } from '@nestjs/common';
import { AdminAccessController } from './admin-access.controller';
import { AdminAccessService } from './admin-access.service';
import { InstanceModulesModule } from '../../instance-modules/instance-modules.module';
import { AdminResourceInterceptor } from './admin-resource.interceptor';

@Module({
  imports: [InstanceModulesModule],
  controllers: [AdminAccessController],
  providers: [AdminAccessService, AdminResourceInterceptor],
  exports: [AdminAccessService, AdminResourceInterceptor],
})
export class AdminAccessModule {}
