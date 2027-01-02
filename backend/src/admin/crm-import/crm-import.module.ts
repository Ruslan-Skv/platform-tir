import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module';
import { ContractDocumentPackagesModule } from '../contract-document-packages/contract-document-packages.module';
import { CustomersModule } from '../customers/customers.module';
import { MeasurementsModule } from '../measurements/measurements.module';
import { CrmImportApplyService } from './crm-import-apply.service';
import { CrmImportController } from './crm-import.controller';
import { CrmImportService } from './crm-import.service';

/** Импорт из Excel в CRM: записи создаются сервисами клиентов, замеров и пакетов документов. */
@Module({
  imports: [DatabaseModule, CustomersModule, MeasurementsModule, ContractDocumentPackagesModule],
  controllers: [CrmImportController],
  providers: [CrmImportService, CrmImportApplyService],
})
export class CrmImportModule {}
