import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module';
import { ContractDocumentNumberingModule } from '../../contract-document-numbering/contract-document-numbering.module';
import { ContractConcludedNotifyModule } from '../../contract-concluded-notify/contract-concluded-notify.module';
import { ContractDocumentSigningModule } from '../../contract-document-signing/contract-document-signing.module';
import { RepairSchedulesModule } from '../repair-schedules/repair-schedules.module';
import { MoneyMovementsModule } from '../money-movements/money-movements.module';
import { SalaryModule } from '../salary/salary.module';
import { ContractDocumentPaymentInvoicesService } from './invoices/contract-document-payment-invoices.service';
import { ContractDocumentPaymentInvoiceEpService } from './invoices/contract-document-payment-invoice-ep.service';
import { ContractDocumentPackagePaymentsService } from './payments/contract-document-package-payments.service';
import { ContractDocumentPackageInstallerAdvancesService } from './payments/contract-document-package-installer-advances.service';
import { ContractDocumentPackagesController } from './contract-document-packages.controller';
import { ContractDocumentPackagesService } from './contract-document-packages.service';
import { ContractDocumentPackageCrudService } from './contract-document-package-crud.service';
import { ContractDocumentPackageSigningRevertService } from './signing/contract-document-package-signing-revert.service';
import { ContractDocumentPackageSigningReSignService } from './signing/contract-document-package-signing-resign.service';
import { ContractDocumentPackageActReplacementService } from './acts/contract-document-package-act-replacement.service';
import { ContractDocumentPackageListService } from './list-pipeline/contract-document-package-list.service';
import { ContractDocumentPackageGlobalLibraryService } from './contract-document-package-global-library.service';
import { ContractDocumentPackageEstimatePresetsService } from './contract-document-package-estimate-presets.service';
import { ContractDocumentPackageEstimateTransferService } from './contract-document-package-estimate-transfer.service';
import { ContractDocumentPackageDiagnosticExportService } from './contract-document-package-diagnostic-export.service';
import { ContractDocumentPackageKindSettingsService } from './contract-document-package-kind-settings.service';
import { ContractDocumentPackageCeilingsPriceListService } from './contract-document-package-ceilings-price-list.service';

@Module({
  imports: [
    DatabaseModule,
    RepairSchedulesModule,
    ContractDocumentNumberingModule,
    MoneyMovementsModule,
    ContractConcludedNotifyModule,
    ContractDocumentSigningModule,
    SalaryModule,
  ],
  controllers: [ContractDocumentPackagesController],
  providers: [
    ContractDocumentPackagesService,
    ContractDocumentPackageCrudService,
    ContractDocumentPackageSigningRevertService,
    ContractDocumentPackageSigningReSignService,
    ContractDocumentPackageActReplacementService,
    ContractDocumentPackageListService,
    ContractDocumentPackageGlobalLibraryService,
    ContractDocumentPackageEstimatePresetsService,
    ContractDocumentPackageEstimateTransferService,
    ContractDocumentPackageDiagnosticExportService,
    ContractDocumentPackageKindSettingsService,
    ContractDocumentPackageCeilingsPriceListService,
    ContractDocumentPackagePaymentsService,
    ContractDocumentPackageInstallerAdvancesService,
    ContractDocumentPaymentInvoicesService,
    ContractDocumentPaymentInvoiceEpService,
  ],
  exports: [
    ContractDocumentPackagesService,
    ContractDocumentPaymentInvoicesService,
    ContractDocumentPackagePaymentsService,
    ContractDocumentNumberingModule,
  ],
})
export class ContractDocumentPackagesModule {}
