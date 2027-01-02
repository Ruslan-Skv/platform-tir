import { apiFetch } from '@/shared/lib/api-fetch';

const API_FALLBACK = 'http://localhost:3001/api/v1';

/** Реквизиты исполнителя для оплаты по ссылке (снимок на момент создания ссылки). */
export type PaymentExecutorSnapshot = {
  title: string;
  kind: 'COMPANY' | 'ENTREPRENEUR' | null;
  companyName: string;
  inn: string;
  kpp: string;
  ogrn: string;
  ogrnip: string;
  legalAddress: string;
  bankName: string;
  bik: string;
  corrAccount: string;
  settlementAccount: string;
  email: string;
};

export type PaymentLinkStatus = 'ACTIVE' | 'NOTIFIED' | 'PAID' | 'CANCELLED' | 'EXPIRED';

export type PaymentLinkAdminItem = {
  id: string;
  invoiceId: string | null;
  packageId: string | null;
  payUrl: string;
  status: PaymentLinkStatus;
  /** Сумма строкой «125000.00». */
  amount: string;
  purpose: string;
  customerName: string | null;
  executor: PaymentExecutorSnapshot;
  paymentQrs: Array<{ url: string; title: string }>;
  expiresAt: string | null;
  notifiedAt: string | null;
  notifierName: string | null;
  notifierComment: string | null;
  paidAt: string | null;
  paymentId: string | null;
  confirmedAt: string | null;
  /** Оплачена онлайн (через провайдера). */
  onlinePaid: boolean;
  createdAt: string;
};

export type PublicPaymentLink = {
  status: PaymentLinkStatus;
  amount: string;
  purpose: string;
  customerName: string | null;
  executor: PaymentExecutorSnapshot;
  paymentQrs: Array<{ url: string; title: string }>;
  expiresAt: string | null;
  notifiedAt: string | null;
  paidAt: string | null;
  canNotify: boolean;
  /** Кнопка «Оплатить онлайн» (настроена ЮKassa и ссылка ещё ждёт оплаты). */
  onlinePayment: boolean;
};

export type CreatePaymentLinkInput = {
  packageId?: string;
  invoiceId?: string;
  amount?: number;
  purpose?: string;
  customerName?: string;
  expiresInDays?: number;
  paymentQrs?: Array<{ url: string; title?: string }>;
};

function getApiBaseUrl(): string {
  const raw = (process.env.NEXT_PUBLIC_API_URL ?? '').trim();
  if (!raw) return API_FALLBACK;
  if (raw.startsWith('/')) {
    if (typeof window !== 'undefined') return `${window.location.origin}${raw.replace(/\/$/, '')}`;
    return API_FALLBACK;
  }
  if (!/^https?:\/\//i.test(raw)) return `https://${raw.replace(/\/$/, '')}`;
  return raw.replace(/\/$/, '');
}

function getAdminAuthHeaders(): HeadersInit {
  if (typeof window === 'undefined') return {};
  const token = localStorage.getItem('admin_token') || localStorage.getItem('user_token');
  const headers: HeadersInit = {};
  if (token) (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
  return headers;
}

function parseApiError(text: string, fallback: string): string {
  try {
    const json = JSON.parse(text) as { message?: string | string[] };
    if (typeof json.message === 'string') return json.message;
    if (Array.isArray(json.message)) return json.message.join(', ');
  } catch {
    if (text) return text.slice(0, 200);
  }
  return fallback;
}

async function adminCall<T>(url: string, init: RequestInit, fallback: string): Promise<T> {
  const res = await apiFetch(`${getApiBaseUrl()}${url}`, {
    ...init,
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(parseApiError(text, fallback));
  }
  return (await res.json()) as T;
}

export function listPaymentLinks(query: { packageId?: string; invoiceId?: string }) {
  const params = new URLSearchParams();
  if (query.packageId) params.set('packageId', query.packageId);
  if (query.invoiceId) params.set('invoiceId', query.invoiceId);
  return adminCall<PaymentLinkAdminItem[]>(
    `/admin/contract-document-payment-links?${params}`,
    {},
    'Не удалось загрузить ссылки на оплату'
  );
}

export function createPaymentLink(input: CreatePaymentLinkInput) {
  return adminCall<PaymentLinkAdminItem>(
    '/admin/contract-document-payment-links',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
    'Не удалось создать ссылку на оплату'
  );
}

export function cancelPaymentLink(id: string) {
  return adminCall<PaymentLinkAdminItem>(
    `/admin/contract-document-payment-links/${encodeURIComponent(id)}/cancel`,
    { method: 'POST' },
    'Не удалось отозвать ссылку'
  );
}

export function dismissPaymentLinkNotification(id: string) {
  return adminCall<PaymentLinkAdminItem>(
    `/admin/contract-document-payment-links/${encodeURIComponent(id)}/dismiss-notification`,
    { method: 'POST' },
    'Не удалось снять отметку об оплате'
  );
}

/** Провести оплату: запись в журнале оплат пакета, ссылка → «оплачена». */
export function confirmPaymentLink(
  id: string,
  body: { paymentDate?: string; paymentForm?: string; paymentType?: string } = {}
) {
  return adminCall<PaymentLinkAdminItem>(
    `/admin/contract-document-payment-links/${encodeURIComponent(id)}/confirm`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
    'Не удалось провести оплату'
  );
}

async function publicCall<T>(url: string, init: RequestInit, fallback: string): Promise<T> {
  // Тот же базовый адрес, что у страницы подписания (/sign/<token>)
  const res = await fetch(`${getApiBaseUrl()}${url}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(parseApiError(text, fallback));
  }
  return (await res.json()) as T;
}

export function getPublicPaymentLink(token: string) {
  return publicCall<PublicPaymentLink>(
    `/payment-links/${encodeURIComponent(token)}`,
    {},
    'Ссылка недействительна'
  );
}

export function notifyPaymentLink(
  token: string,
  body: { confirmed: boolean; name?: string; comment?: string }
) {
  return publicCall<PublicPaymentLink>(
    `/payment-links/${encodeURIComponent(token)}/notify`,
    { method: 'POST', body: JSON.stringify(body) },
    'Не удалось отправить подтверждение'
  );
}

export function startPaymentLinkOnline(token: string) {
  return publicCall<{ paymentId: string; confirmationUrl: string | null }>(
    `/payment-links/${encodeURIComponent(token)}/online`,
    { method: 'POST' },
    'Не удалось начать оплату'
  );
}

/** Статус ссылки для интерфейса менеджера. */
export function paymentLinkStatusLabel(status: PaymentLinkStatus): string {
  switch (status) {
    case 'ACTIVE':
      return 'Активна';
    case 'NOTIFIED':
      return 'Заказчик сообщил об оплате';
    case 'PAID':
      return 'Оплачена';
    case 'CANCELLED':
      return 'Отозвана';
    case 'EXPIRED':
      return 'Истекла';
    default:
      return '';
  }
}

/** «125000.50» → «125 000,50 ₽»; целые — без копеек («100 000 ₽»). */
export function formatPaymentLinkAmount(amount: string | number): string {
  const number = Number(amount);
  if (!Number.isFinite(number)) return '—';
  const fractionDigits = Number.isInteger(number) ? 0 : 2;
  return `${number.toLocaleString('ru-RU', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  })} ₽`;
}
