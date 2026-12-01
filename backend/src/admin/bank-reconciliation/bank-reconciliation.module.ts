import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module';
import { BankReconciliationController } from './bank-reconciliation.controller';
import { BankReconciliationLinksService } from './bank-reconciliation-links.service';
import { BankReconciliationService } from './bank-reconciliation.service';

@Module({
  imports: [DatabaseModule],
  controllers: [BankReconciliationController],
  providers: [BankReconciliationService, BankReconciliationLinksService],
  exports: [BankReconciliationService],
})
export class BankReconciliationModule {}
