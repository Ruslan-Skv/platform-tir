import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { OriginGuard } from '../../common/guards/origin.guard';
import { PublicNotifyPaymentLinkDto } from './dto/payment-link.dto';
import { ContractDocumentPaymentLinksPublicService } from './payment-links-public.service';

@Controller('payment-links')
export class ContractDocumentPaymentLinksPublicController {
  constructor(private readonly links: ContractDocumentPaymentLinksPublicService) {}

  @Get(':token')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  getPublic(@Param('token') token: string) {
    return this.links.getPublic(token);
  }

  @Post(':token/notify')
  @HttpCode(200)
  @UseGuards(OriginGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  notify(@Param('token') token: string, @Body() body: PublicNotifyPaymentLinkDto) {
    return this.links.notify(token, {
      confirmed: body.confirmed,
      name: body.name,
      comment: body.comment,
    });
  }

  @Post(':token/online')
  @HttpCode(200)
  @UseGuards(OriginGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  startOnline(@Param('token') token: string) {
    return this.links.startOnline(token);
  }

  /** Уведомление ЮKassa: без авторизации и OriginGuard — статус сверяем через API ЮKassa. */
  @Post('webhook/yookassa')
  @HttpCode(200)
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  yookassaWebhook(@Body() body: unknown) {
    return this.links.handleYookassaWebhook(body);
  }
}
