import type { PaymentLinkAdminItem } from '@/shared/api/contract-documents/payment-links';
import { formatPaymentLinkAmount } from '@/shared/api/contract-documents/payment-links';

/** Что показать менеджеру по текущей ссылке на оплату. */
export type PaymentLinkViewState =
  | { kind: 'none' }
  | { kind: 'active'; link: PaymentLinkAdminItem }
  | { kind: 'notified'; link: PaymentLinkAdminItem }
  | { kind: 'paid'; link: PaymentLinkAdminItem; needsJournal: boolean }
  | { kind: 'closed'; link: PaymentLinkAdminItem };

export function paymentLinkViewState(link: PaymentLinkAdminItem | null): PaymentLinkViewState {
  if (!link) return { kind: 'none' };
  switch (link.status) {
    case 'ACTIVE':
      return { kind: 'active', link };
    case 'NOTIFIED':
      return { kind: 'notified', link };
    case 'PAID':
      return { kind: 'paid', link, needsJournal: !link.paymentId && Boolean(link.packageId) };
    default:
      return { kind: 'closed', link };
  }
}

/** Текст для мессенджера: заказчику достаточно суммы, основания и ссылки. */
export function buildPaymentLinkMessage(
  link: PaymentLinkAdminItem,
  customerName?: string | null
): string {
  const lines = ['Оплата по счёту'];
  if (customerName?.trim() || link.customerName?.trim()) {
    lines.push(`Заказчик: ${(customerName || link.customerName || '').trim()}`);
  }
  lines.push(`За что: ${link.purpose}`);
  lines.push(`Сумма: ${formatPaymentLinkAmount(link.amount)}`);
  lines.push(`Ссылка для оплаты: ${link.payUrl}`);
  lines.push('Откройте ссылку: там реквизиты, QR для оплаты и кнопка «Я оплатил(а)».');
  return lines.join('\n');
}

export const PAYMENT_LINK_FORM_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'INVOICE', label: 'По счёту (перевод)' },
  { value: 'QR', label: 'QR-код / СБП' },
  { value: 'TERMINAL', label: 'Терминал' },
  { value: 'BANK_APP', label: 'Банковское приложение' },
  { value: 'CASH', label: 'Наличные' },
];
