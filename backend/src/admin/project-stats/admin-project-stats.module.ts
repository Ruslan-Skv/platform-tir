import { Module } from '@nestjs/common';
import { AdminProjectStatsController } from './admin-project-stats.controller';
import { AdminProjectStatsService } from './admin-project-stats.service';

@Module({
  controllers: [AdminProjectStatsController],
  providers: [AdminProjectStatsService],
})
export class AdminProjectStatsModule {}
