import { Module } from '@nestjs/common';

import { ContractDocumentPackagesModule } from '../contract-document-packages/contract-document-packages.module';
import { BellPushModule } from '../../bell-push/bell-push.module';
import { DatabaseModule } from '../../database/database.module';
import { ContractDocumentPaymentLinksAdminController } from './payment-links-admin.controller';
import { ContractDocumentPaymentLinksPublicController } from './payment-links-public.controller';
import { ContractDocumentPaymentLinksPublicService } from './payment-links-public.service';
import { ContractDocumentPaymentLinksService } from './payment-links.service';
import { PaymentLinkNotifyService } from './payment-link-notify.service';
import { PaymentLinkYookassaService } from './payment-link-yookassa.service';

@Module({
  imports: [DatabaseModule, BellPushModule, ContractDocumentPackagesModule],
  controllers: [
    ContractDocumentPaymentLinksPublicController,
    ContractDocumentPaymentLinksAdminController,
  ],
  providers: [
    ContractDocumentPaymentLinksService,
    ContractDocumentPaymentLinksPublicService,
    PaymentLinkNotifyService,
    PaymentLinkYookassaService,
  ],
})
export class ContractDocumentPaymentLinksModule {}
