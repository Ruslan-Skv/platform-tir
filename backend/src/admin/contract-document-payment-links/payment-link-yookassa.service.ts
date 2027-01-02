import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** Платеж ЮKassa (подмножество ответа API v3). */
export type YookassaPayment = {
  id: string;
  status: 'pending' | 'waiting_for_capture' | 'succeeded' | 'canceled';
  paidAt?: string | null;
  amount?: { value: string; currency: string };
  metadata?: Record<string, unknown>;
};

export type YookassaCreateResult = {
  paymentId: string;
  /** Страница ЮKassa для оплаты (redirect). */
  confirmationUrl: string | null;
};

export const YOOKASSA_API_BASE = 'https://api.yookassa.ru/v3';
const YOOKASSA_TIMEOUT_MS = 15_000;

/**
 * Онлайн-оплата через ЮKassa (API «ЮMoney для бизнеса»). Настраивается необязательно:
 * без YOOKASSA_SHOP_ID / YOOKASSA_SECRET_KEY кнопка онлайн-оплаты на странице не показывается,
 * ссылка работает в режиме «перевод по реквизитам / QR + «Я оплатил(а)».
 */
@Injectable()
export class PaymentLinkYookassaService {
  private readonly logger = new Logger(PaymentLinkYookassaService.name);

  constructor(private readonly config: ConfigService) {}

  get isConfigured(): boolean {
    return Boolean(this.shopId && this.secretKey);
  }

  private get shopId(): string {
    return (this.config.get<string>('YOOKASSA_SHOP_ID') ?? '').trim();
  }

  private get secretKey(): string {
    return (this.config.get<string>('YOOKASSA_SECRET_KEY') ?? '').trim();
  }

  private async request<T>(
    path: string,
    init: { method: string; body?: unknown; idempotenceKey?: string },
  ): Promise<T> {
    if (!this.isConfigured) throw new Error('ЮKassa не настроена');
    const headers: Record<string, string> = {
      Authorization: `Basic ${Buffer.from(`${this.shopId}:${this.secretKey}`).toString('base64')}`,
      'Content-Type': 'application/json',
    };
    if (init.idempotenceKey) headers['Idempotence-Key'] = init.idempotenceKey;
    const res = await fetch(`${YOOKASSA_API_BASE}${path}`, {
      method: init.method,
      headers,
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(YOOKASSA_TIMEOUT_MS),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`ЮKassa ${init.method} ${path}: ${res.status} ${text.slice(0, 200)}`);
    }
    return (await res.json()) as T;
  }

  /** Платёж с подтверждением по ссылке: заказчик возвращается на страницу оплаты. */
  async createPayment(input: {
    paymentLinkId: string;
    amount: string;
    description: string;
    returnUrl: string;
  }): Promise<YookassaCreateResult> {
    const payment = await this.request<YookassaPayment>('/payments', {
      method: 'POST',
      // Идемпотентность по ссылке: повторный вызов не создаёт второй платёж
      idempotenceKey: `payment-link-${input.paymentLinkId}`,
      body: {
        amount: { value: input.amount, currency: 'RUB' },
        capture: true,
        confirmation: { type: 'redirect', return_url: input.returnUrl },
        description: input.description.slice(0, 128),
        metadata: { paymentLinkId: input.paymentLinkId },
      },
    });
    const confirmation = (payment as { confirmation?: { type?: string; confirmationUrl?: string } })
      .confirmation;
    return { paymentId: payment.id, confirmationUrl: confirmation?.confirmationUrl ?? null };
  }

  /**
   * Проверка уведомления по API (рекомендация ЮKassa): статус платежа узнаём не из
   * тела вебхука, а запросом к API — подделать тело недостаточно.
   */
  async fetchPayment(paymentId: string): Promise<YookassaPayment | null> {
    try {
      return await this.request<YookassaPayment>(`/payments/${encodeURIComponent(paymentId)}`, {
        method: 'GET',
      });
    } catch (err) {
      this.logger.warn(
        `ЮKassa: не удалось получить платёж ${paymentId}: ${(err as Error).message}`,
      );
      return null;
    }
  }
}
