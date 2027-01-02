import { Module } from '@nestjs/common';
import { BellPushModule } from '../../bell-push/bell-push.module';
import { DatabaseModule } from '../../database/database.module';
import { AdminBellDismissedService } from './admin-bell-dismissed.service';
import { AdminBellHistoryService } from './services/admin-bell-history.service';
import { AdminBellTrainingFeedService } from './admin-bell-training-feed.service';
import { AdminBellWorkDayFeedService } from './admin-bell-work-day-feed.service';
import { AdminBellWaybillFeedService } from './admin-bell-waybill-feed.service';
import { AdminBellInstallationScheduleFeedService } from './admin-bell-installation-schedule-feed.service';
import { AdminBellRepairScheduleFeedService } from './admin-bell-repair-schedule-feed.service';
import { AdminBellFurnitureScheduleFeedService } from './admin-bell-furniture-schedule-feed.service';
import { AdminBellMeasurementFeedService } from './services/admin-bell-measurement-feed.service';
import { AdminBellIncassationFeedService } from './services/admin-bell-incassation-feed.service';
import { AdminBellInstallerAdvanceSheetFeedService } from './services/admin-bell-installer-advance-sheet-feed.service';
import { AdminBellSalesTotalsFeedService } from './services/admin-bell-sales-totals-feed.service';
import { AdminBellCalendarFeedService } from './admin-bell-calendar-feed.service';
import { AdminBellMeetingsFeedService } from './services/admin-bell-meetings-feed.service';
import { AdminBellMessengerFeedService } from './admin-bell-messenger-feed.service';
import { AdminBellRemoteHelpFeedService } from './services/admin-bell-remote-help-feed.service';
import { AdminBellKanbanFeedService } from './admin-bell-kanban-feed.service';
import { AdminBellContractSigningFeedService } from './services/admin-bell-contract-signing-feed.service';
import { AdminBellPaymentLinkFeedService } from './services/admin-bell-payment-link-feed.service';
import { AdminBellContractConcludedFeedService } from './services/admin-bell-contract-concluded-feed.service';
import { AdminExternalNotifyService } from '../external-notify/admin-external-notify.service';
import { AdminNotificationsController } from './admin-notifications.controller';
import { AdminNotificationsService } from './admin-notifications.service';

@Module({
  imports: [DatabaseModule, BellPushModule],
  controllers: [AdminNotificationsController],
  providers: [
    AdminNotificationsService,
    AdminExternalNotifyService,
    AdminBellDismissedService,
    AdminBellHistoryService,
    AdminBellTrainingFeedService,
    AdminBellWorkDayFeedService,
    AdminBellWaybillFeedService,
    AdminBellInstallationScheduleFeedService,
    AdminBellRepairScheduleFeedService,
    AdminBellFurnitureScheduleFeedService,
    AdminBellMeasurementFeedService,
    AdminBellIncassationFeedService,
    AdminBellInstallerAdvanceSheetFeedService,
    AdminBellSalesTotalsFeedService,
    AdminBellCalendarFeedService,
    AdminBellMeetingsFeedService,
    AdminBellMessengerFeedService,
    AdminBellKanbanFeedService,
    AdminBellRemoteHelpFeedService,
    AdminBellContractSigningFeedService,
    AdminBellContractConcludedFeedService,
    AdminBellPaymentLinkFeedService,
  ],
  exports: [AdminNotificationsService, BellPushModule],
})
export class AdminNotificationsModule {}
