import { Module } from '@nestjs/common';

import { BellPushModule } from '../../bell-push/bell-push.module';
import { DatabaseModule } from '../../database/database.module';
import { IncassationNotifyService } from './incassation-notify.service';
import { ManualEntriesService } from './manual-entries.service';
import { ManagerIncassationsService } from './manager-incassations.service';
import { ManagerSalesStatsService } from './manager-sales-stats.service';
import { MoneyMovementPackageSnapshotService } from './money-movement-package-snapshot.service';
import { MoneyMovementsController } from './money-movements.controller';
import { MoneyMovementsService } from './money-movements.service';
import { SalesTotalsNotifyService } from './sales-totals-notify.service';

@Module({
  imports: [DatabaseModule, BellPushModule],
  controllers: [MoneyMovementsController],
  providers: [
    MoneyMovementsService,
    MoneyMovementPackageSnapshotService,
    ManualEntriesService,
    IncassationNotifyService,
    ManagerIncassationsService,
    ManagerSalesStatsService,
    SalesTotalsNotifyService,
  ],
  exports: [MoneyMovementsService, MoneyMovementPackageSnapshotService],
})
export class MoneyMovementsModule {}
