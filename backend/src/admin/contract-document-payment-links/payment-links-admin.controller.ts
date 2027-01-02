import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import type { RequestWithUser } from '../../common/types/request-with-user.types';
import {
  ConfirmPaymentLinkDto,
  CreatePaymentLinkDto,
  PaymentLinksQueryDto,
} from './dto/payment-link.dto';
import { ContractDocumentPaymentLinksService } from './payment-links.service';

/** Те же роли, что у пакетов договоров и ЭП-подписания; ресурсные права — через admin.accounting.invoices. */
const CRM_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'MODERATOR',
  'SUPPORT',
  'MANAGER',
  'TECHNOLOGIST',
  'BRIGADIER',
  'LEAD_SPECIALIST_FURNITURE',
  'LEAD_SPECIALIST_WINDOWS_DOORS',
  'SURVEYOR',
  'DRIVER',
  'INSTALLER',
] as const;

@Controller('admin/contract-document-payment-links')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...CRM_ROLES)
export class ContractDocumentPaymentLinksAdminController {
  constructor(private readonly links: ContractDocumentPaymentLinksService) {}

  @Get()
  list(@Query() query: PaymentLinksQueryDto) {
    return this.links.list(query);
  }

  @Post()
  create(@Body() dto: CreatePaymentLinkDto, @Req() req: RequestWithUser) {
    return this.links.create(dto, req.user?.id);
  }

  @Post(':id/cancel')
  cancel(@Param('id') id: string) {
    return this.links.cancel(id);
  }

  @Post(':id/dismiss-notification')
  dismissNotification(@Param('id') id: string) {
    return this.links.dismissNotification(id);
  }

  @Post(':id/confirm')
  confirm(
    @Param('id') id: string,
    @Body() dto: ConfirmPaymentLinkDto,
    @Req() req: RequestWithUser,
  ) {
    return this.links.confirm(id, dto, req.user?.id);
  }
}
