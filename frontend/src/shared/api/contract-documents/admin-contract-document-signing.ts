import { apiFetch } from '@/shared/lib/api-fetch';

const API_FALLBACK = 'http://localhost:3001/api/v1';

function getApiBaseUrl(): string {
  const raw = (process.env.NEXT_PUBLIC_API_URL ?? '').trim();
  if (!raw) return API_FALLBACK;
  if (raw.startsWith('/')) {
    if (typeof window !== 'undefined') {
      return `${window.location.origin}${raw.replace(/\/$/, '')}`;
    }
    return API_FALLBACK;
  }
  if (!/^https?:\/\//i.test(raw)) {
    return `https://${raw.replace(/\/$/, '')}`;
  }
  return raw.replace(/\/$/, '');
}

function getAdminAuthHeaders(): HeadersInit {
  if (typeof window === 'undefined') return {};
  const token = localStorage.getItem('admin_token') || localStorage.getItem('user_token');
  const headers: HeadersInit = {};
  if (token) {
    (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

export type ContractDocumentSigningSessionStatus =
  | 'PENDING'
  | 'VIEWED'
  | 'SIGNED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'CANCELLED';

export type SigningSessionDocument = {
  tabId: string;
  label: string;
  fileUrl: string;
  fileName: string;
  /** SHA-256 содержимого, отправленного заказчику (для PDF — после штампа Подрядчика). */
  sha256?: string;
  /** Проставлен ли штамп ПЭП Подрядчика (PDF; внешние файлы — false). */
  stamped?: boolean;
  /** Копия файла с отметкой о подписании заказчиком (после подписания). */
  signedFileUrl?: string;
  /** Справочное вложение (карточка реквизитов): для ознакомления, ЭП не подписывается. */
  unsignedAttachment?: boolean;
};

/** Фотоотчёт к акту (цифровая приёмка): показывается заказчику на странице подписания. */
export type SigningPhotoReportItem = {
  fileUrl: string;
  fileName: string;
};

/** Публичный этап сессии: для акта сдачи-приёмки заказчику предлагается комментарий к приёмке. */
export type PublicSigningStage = 'CONTRACT' | 'ACT_START' | 'ACT_ACCEPTANCE' | 'ADDENDUM' | null;

export const SIGNING_PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp';
export const SIGNING_PHOTO_MAX_FILES = 12;

export type ContractDocumentSigningSessionCreated = {
  id: string;
  token: string;
  signUrl: string;
  otpCode: string;
  status: ContractDocumentSigningSessionStatus;
  expiresAt: string;
  customerEmail: string | null;
  customerPhone: string | null;
  customerName: string | null;
  documents: SigningSessionDocument[];
  photoReport: SigningPhotoReportItem[];
  emailSent: boolean;
};

export type ContractDocumentSigningSessionListItem = {
  id: string;
  status: ContractDocumentSigningSessionStatus;
  signUrl: string;
  customerName: string | null;
  customerPhone: string | null;
  customerEmail: string | null;
  documents: SigningSessionDocument[];
  managerNote: string | null;
  expiresAt: string;
  viewedAt: string | null;
  signedAt: string | null;
  rejectedAt: string | null;
  rejectionReason: string | null;
  signedName: string | null;
  contractorLabel: string | null;
  contractorSignatory: string | null;
  signedPackageUrl: string | null;
  photoReport: SigningPhotoReportItem[];
  /** Комментарий заказчика при подписании (например, замечания к приёмке). */
  customerComment: string | null;
  createdAt: string;
};

export type PublicSigningSession = {
  status: ContractDocumentSigningSessionStatus;
  customerName: string | null;
  contractTitle: string | null;
  packageKind: string;
  managerNote: string | null;
  expiresAt: string;
  viewedAt: string | null;
  signedAt: string | null;
  rejectedAt: string | null;
  signedName: string | null;
  /** QR-коды для оплаты (до двух), если менеджер приложил их к отправке. */
  paymentQrs?: Array<{ url: string; title?: string }>;
  documents: SigningSessionDocument[];
  /** Этап сессии (акт сдачи-приёмки — заказчику предлагается комментарий к приёмке). */
  stage?: PublicSigningStage;
  /** Фотоотчёт к акту: снимки выполненных работ. */
  photoReport?: SigningPhotoReportItem[];
  customerComment?: string | null;
  canSign: boolean;
};

export async function createPackageSigningSession(
  packageId: string,
  input: {
    documents: Array<{
      tabId: string;
      label: string;
      file: Blob;
      fileName: string;
      isExternalFile?: boolean;
      /** Справочное вложение (карточка реквизитов): направить без ЭП-штампов и подписанных копий. */
      unsignedAttachment?: boolean;
    }>;
    customerName?: string;
    customerPhone?: string;
    customerEmail?: string;
    managerNote?: string;
    expiresInDays?: number;
    sendEmail?: boolean;
    contractorLabel?: string;
    contractorSignatory?: string;
    /** QR-коды для оплаты (до двух) из карточки исполнителя; показываются заказчику на странице подписания. */
    paymentQrs?: Array<{ url: string; title?: string }>;
    /** Фотоотчёт к акту (сдачи-приёмки / начала работ). */
    photoReportFiles?: Array<{ file: Blob; fileName: string }>;
  }
): Promise<ContractDocumentSigningSessionCreated> {
  const form = new FormData();
  form.append(
    'documentsMeta',
    JSON.stringify(
      input.documents.map((d) => ({
        tabId: d.tabId,
        label: d.label,
        ...(d.isExternalFile ? { isExternalFile: true } : {}),
        ...(d.unsignedAttachment ? { unsignedAttachment: true } : {}),
      }))
    )
  );
  for (const doc of input.documents) {
    form.append('files', doc.file, doc.fileName);
  }
  for (const photo of input.photoReportFiles ?? []) {
    form.append('photoReportFiles', photo.file, photo.fileName);
  }
  if (input.customerName) form.append('customerName', input.customerName);
  if (input.customerPhone) form.append('customerPhone', input.customerPhone);
  if (input.customerEmail) form.append('customerEmail', input.customerEmail);
  if (input.managerNote) form.append('managerNote', input.managerNote);
  if (input.expiresInDays != null) form.append('expiresInDays', String(input.expiresInDays));
  if (input.sendEmail) form.append('sendEmail', 'true');
  if (input.contractorLabel) form.append('contractorLabel', input.contractorLabel);
  if (input.contractorSignatory) form.append('contractorSignatory', input.contractorSignatory);
  if (input.paymentQrs?.length) {
    form.append(
      'paymentQrs',
      JSON.stringify(input.paymentQrs.map((qr) => ({ url: qr.url, title: qr.title ?? '' })))
    );
  }

  const res = await fetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${packageId}/signing-sessions`,
    {
      method: 'POST',
      headers: getAdminAuthHeaders(),
      body: form,
    }
  );
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let message = 'Не удалось создать ссылку на подписание';
    try {
      const json = JSON.parse(text) as { message?: string | string[] };
      if (typeof json.message === 'string') message = json.message;
      else if (Array.isArray(json.message)) message = json.message.join(', ');
    } catch {
      if (text) message = text.slice(0, 200);
    }
    throw new Error(message);
  }
  return (await res.json()) as ContractDocumentSigningSessionCreated;
}

export async function listPackageSigningSessions(
  packageId: string
): Promise<ContractDocumentSigningSessionListItem[]> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${packageId}/signing-sessions`,
    { headers: getAdminAuthHeaders() }
  );
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(parseApiErrorMessage(text, 'Не удалось загрузить сессии подписания'));
  }
  return (await res.json()) as ContractDocumentSigningSessionListItem[];
}

export async function cancelPackageSigningSession(
  packageId: string,
  sessionId: string
): Promise<ContractDocumentSigningSessionListItem> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${packageId}/signing-sessions/${sessionId}/cancel`,
    { method: 'POST', headers: getAdminAuthHeaders() }
  );
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(parseApiErrorMessage(text, 'Не удалось отозвать ссылку'));
  }
  return (await res.json()) as ContractDocumentSigningSessionListItem;
}

/** (Пере)генерация подписанных копий с отметками ЭП и единого PDF-комплекта. */
export async function finalizePackageSigningSession(
  packageId: string,
  sessionId: string,
  opts?: { notifyCustomer?: boolean }
): Promise<ContractDocumentSigningSessionListItem> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${packageId}/signing-sessions/${sessionId}/finalize`,
    {
      method: 'POST',
      headers: { ...getAdminAuthHeaders(), 'Content-Type': 'application/json' },
      // notifyCustomer: false — переформирование по кнопке без повторного письма заказчику.
      body: JSON.stringify({ email: opts?.notifyCustomer !== false }),
    }
  );
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(parseApiErrorMessage(text, 'Не удалось сформировать подписанный комплект'));
  }
  return (await res.json()) as ContractDocumentSigningSessionListItem;
}

function parseApiErrorMessage(text: string, fallback: string): string {
  try {
    const json = JSON.parse(text) as { message?: string | string[] };
    if (typeof json.message === 'string') return json.message;
    if (Array.isArray(json.message)) return json.message.join(', ');
  } catch {
    if (text) return text.slice(0, 200);
  }
  return fallback;
}

export async function getPublicSigningSession(token: string): Promise<PublicSigningSession> {
  const res = await fetch(
    `${getApiBaseUrl()}/contract-document-signing/${encodeURIComponent(token)}`
  );
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(parseApiErrorMessage(text, 'Ссылка недействительна'));
  }
  return (await res.json()) as PublicSigningSession;
}

export async function markPublicSigningViewed(token: string): Promise<PublicSigningSession> {
  const res = await fetch(
    `${getApiBaseUrl()}/contract-document-signing/${encodeURIComponent(token)}/view`,
    { method: 'POST' }
  );
  if (!res.ok) throw new Error('Не удалось отметить просмотр');
  return (await res.json()) as PublicSigningSession;
}

export async function signPublicSigningSession(
  token: string,
  body: { otpCode: string; signedName: string; consent: boolean; comment?: string }
): Promise<PublicSigningSession> {
  const res = await fetch(
    `${getApiBaseUrl()}/contract-document-signing/${encodeURIComponent(token)}/sign`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let message = 'Не удалось подписать';
    try {
      const json = JSON.parse(text) as { message?: string | string[] };
      if (typeof json.message === 'string') message = json.message;
      else if (Array.isArray(json.message)) message = json.message.join(', ');
    } catch {
      if (text) message = text.slice(0, 200);
    }
    throw new Error(message);
  }
  return (await res.json()) as PublicSigningSession;
}

export async function rejectPublicSigningSession(
  token: string,
  reason?: string
): Promise<PublicSigningSession> {
  const res = await fetch(
    `${getApiBaseUrl()}/contract-document-signing/${encodeURIComponent(token)}/reject`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    }
  );
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || 'Не удалось отклонить');
  }
  return (await res.json()) as PublicSigningSession;
}

export function remoteSigningStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case 'PENDING':
      return 'На согласовании';
    case 'VIEWED':
      return 'Просмотрено заказчиком';
    case 'SIGNED':
      return 'Подписано дистанционно';
    case 'REJECTED':
      return 'Отклонено заказчиком';
    case 'EXPIRED':
      return 'Ссылка истекла';
    case 'CANCELLED':
      return 'Отозвано';
    default:
      return '';
  }
}
