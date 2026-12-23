import { Module } from '@nestjs/common';
import { BellPushModule } from '../../bell-push/bell-push.module';
import { DatabaseModule } from '../../database/database.module';
import { ExternalNotifyModule } from '../../external-notify/external-notify.module';
import { WorkScheduleModule } from '../../work-schedule/work-schedule.module';
import { WorkDayJournalService } from './services/work-day-journal.service';
import { WorkDayNoShowService } from './services/work-day-no-show.service';
import { WorkDayNotifyService } from './services/work-day-notify.service';
import { WorkDayScheduleCalendarService } from './services/work-day-schedule-calendar.service';
import { WorkDayExcusesService } from './work-day-excuses.service';
import { WorkDayLeavesService } from './work-day-leaves.service';
import { WorkDayOfficesService } from './work-day-offices.service';
import { WorkDayRequestsService } from './work-day-requests.service';
import { WorkDayUsersService } from './work-day-users.service';
import { WorkDaysController } from './work-days.controller';
import { WorkDaysService } from './work-days.service';

@Module({
  // Праздничные дни (WorkDayHolidaysService) — в общем ядре рабочих графиков
  imports: [DatabaseModule, BellPushModule, ExternalNotifyModule, WorkScheduleModule],
  controllers: [WorkDaysController],
  providers: [
    WorkDaysService,
    WorkDayNotifyService,
    WorkDayNoShowService,
    WorkDayRequestsService,
    WorkDayOfficesService,
    WorkDayJournalService,
    WorkDayScheduleCalendarService,
    WorkDayLeavesService,
    WorkDayExcusesService,
    WorkDayUsersService,
  ],
  exports: [
    WorkDaysService,
    WorkDayRequestsService,
    WorkDayJournalService,
    WorkDayScheduleCalendarService,
  ],
})
export class WorkDaysModule {}
