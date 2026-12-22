import { Module } from '@nestjs/common';
import { CustomersService } from './customers.service';
import { CustomersDirectoryService } from './customers-directory.service';
import { CustomersCrmService } from './customers-crm.service';
import { CustomersDuplicatesService } from './customers-duplicates.service';
import { CustomersMergeService } from './merge/customers-merge.service';
import { CustomersController } from './customers.controller';
import { DatabaseModule } from '../../database/database.module';
import { MoneyMovementsModule } from '../money-movements/money-movements.module';
import { ContractDocumentPackageEstimatePresetsService } from '../contract-document-packages/contract-document-package-estimate-presets.service';
import { ContractDocumentPackageCustomerSyncService } from '../contract-document-packages/customer-sync/contract-document-package-customer-sync.service';

@Module({
  imports: [DatabaseModule, MoneyMovementsModule],
  controllers: [CustomersController],
  providers: [
    CustomersService,
    CustomersDirectoryService,
    CustomersCrmService,
    CustomersDuplicatesService,
    // Объединение карточек-дублей (суперадмин): перенос связей дубля на основную карточку.
    CustomersMergeService,
    // Синхронизация данных заказчика из карточки CRM в расчёты и пакеты документов;
    // подключены напрямую, без тяжёлого модуля пакетов (синхронизации пакетов нужен
    // ещё снимок журнала ДП — MoneyMovementsModule).
    ContractDocumentPackageEstimatePresetsService,
    ContractDocumentPackageCustomerSyncService,
  ],
  exports: [CustomersService],
})
export class CustomersModule {}
