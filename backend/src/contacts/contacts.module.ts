import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { WorkScheduleModule } from '../work-schedule/work-schedule.module';
import { ContactsScheduleService } from './contacts-schedule.service';
import { ContactsAdminController, ContactsPublicController } from './contacts.controller';
import { ContactsService } from './contacts.service';

@Module({
  // Ядро рабочих графиков: праздники общие для учёта рабочего дня и режима салонов на сайте
  imports: [DatabaseModule, WorkScheduleModule],
  controllers: [ContactsPublicController, ContactsAdminController],
  providers: [ContactsService, ContactsScheduleService],
  exports: [ContactsService],
})
export class ContactsModule {}
