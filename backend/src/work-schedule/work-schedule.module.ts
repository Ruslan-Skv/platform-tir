import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { WorkDayHolidaysService } from './work-day-holidays.service';

/**
 * Общее ядро рабочих графиков: недельные графики офисов и сотрудников, периоды
 * индивидуальных графиков, праздничные дни. Им пользуются и «Рабочие дни»
 * в админке (admin/work-days), и режим работы салонов на сайте (contacts) —
 * поэтому модуль лежит в корне src/ и не зависит от admin.
 */
@Module({
  imports: [DatabaseModule],
  providers: [WorkDayHolidaysService],
  exports: [WorkDayHolidaysService],
})
export class WorkScheduleModule {}
