import { apiFetch } from '@/shared/lib/api-fetch';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

/** Виды импорта: клиенты, замеры, договоры. */
export const CRM_IMPORT_KINDS = ['customers', 'measurements', 'contracts'] as const;

export type CrmImportKind = (typeof CRM_IMPORT_KINDS)[number];

export const CRM_IMPORT_KIND_LABELS: Record<CrmImportKind, string> = {
  customers: 'Клиенты',
  measurements: 'Замеры',
  contracts: 'Договоры',
};

export type CrmImportColumnMeta = {
  key: string;
  label: string;
  required: boolean;
  description: string;
};

export type CrmImportKindMeta = {
  id: CrmImportKind;
  label: string;
  columns: CrmImportColumnMeta[];
  example: Record<string, string>;
};

export type CrmImportMeta = {
  kinds: CrmImportKindMeta[];
  options: {
    packageStatuses: Array<{ value: string; label: string }>;
  };
  directories: {
    managers: Array<{ id: string; name: string; email: string; role: string }>;
    directions: Array<{ id: string; name: string; slug: string }>;
  };
  limits: { maxFileBytes: number; maxRows: number; previewRows: number };
};

export type CrmImportIssue = { severity: 'error' | 'warning'; text: string };

export type CrmImportRowStatus = 'ready' | 'existing' | 'duplicate' | 'error';

export type CrmImportPreviewRow = {
  number: number;
  status: CrmImportRowStatus;
  values: Record<string, string | null>;
  issues: CrmImportIssue[];
  match: {
    type: 'new' | 'existing' | 'duplicate' | 'none';
    label: string;
    customer?: { id: string; label: string; isNew: boolean };
  };
};

export type CrmImportPreview = {
  kind: CrmImportKind;
  fileName: string;
  sheetName: string;
  headers: string[];
  mapping: Array<{ header: string; key: string | null; label: string | null }>;
  unmapped: string[];
  summary: {
    total: number;
    ready: number;
    existing: number;
    duplicate: number;
    error: number;
    warnings: number;
    newCustomers: number;
  };
  rows: CrmImportPreviewRow[];
  truncated: boolean;
};

export type CrmImportApplyOptions = {
  rows?: number[];
  existingCustomers?: 'update' | 'skip';
  createCustomers?: boolean;
  defaultManagerId?: string | null;
};

export type CrmImportApplyRowResult = {
  number: number;
  status: 'created' | 'updated' | 'skipped' | 'error';
  message: string;
  id?: string;
  customerId?: string;
};

export type CrmImportApplyResult = {
  runId: string;
  kind: CrmImportKind;
  summary: { total: number; created: number; updated: number; skipped: number; failed: number };
  rows: CrmImportApplyRowResult[];
};

export type CrmImportRun = {
  id: string;
  kind: CrmImportKind;
  kindLabel: string;
  fileName: string;
  total: number;
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  errors: Array<{ row: number; message: string }>;
  createdBy: string | null;
  createdAt: string;
};

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('admin_token') || localStorage.getItem('user_token');
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function fetchCrmImportMeta(): Promise<CrmImportMeta> {
  const res = await apiFetch(`${API_URL}/admin/crm-import/meta`);
  if (!res.ok) throw new Error('Не удалось загрузить справочник импорта');
  return res.json();
}

/** URL шаблона для <a download>; файл отдаёт бэкенд с Content-Disposition. */
export function crmImportTemplateUrl(kind: CrmImportKind): string {
  return `${API_URL}/admin/crm-import/template?kind=${encodeURIComponent(kind)}`;
}

/** Шаблон xlsx как Blob — авторизация идёт заголовком, поэтому не через <a href>. */
export async function fetchCrmImportTemplate(kind: CrmImportKind): Promise<Blob> {
  const res = await apiFetch(crmImportTemplateUrl(kind));
  if (!res.ok) throw new Error('Не удалось скачать шаблон');
  return res.blob();
}

export async function previewCrmImport(kind: CrmImportKind, file: File): Promise<CrmImportPreview> {
  const form = new FormData();
  form.append('file', file);
  const res = await apiFetch(
    `${API_URL}/admin/crm-import/preview?kind=${encodeURIComponent(kind)}`,
    {
      method: 'POST',
      headers: authHeaders(),
      body: form,
    }
  );
  if (!res.ok) throw new Error(await readErrorMessage(res, 'Не удалось прочитать файл'));
  return res.json();
}

export async function applyCrmImport(
  kind: CrmImportKind,
  file: File,
  options: CrmImportApplyOptions = {}
): Promise<CrmImportApplyResult> {
  const form = new FormData();
  form.append('file', file);
  const qs = new URLSearchParams({ kind, options: JSON.stringify(options) });
  const res = await apiFetch(`${API_URL}/admin/crm-import/apply?${qs.toString()}`, {
    method: 'POST',
    headers: authHeaders(),
    body: form,
  });
  if (!res.ok) throw new Error(await readErrorMessage(res, 'Не удалось применить импорт'));
  return res.json();
}

export async function fetchCrmImportRuns(limit = 20): Promise<CrmImportRun[]> {
  const res = await apiFetch(`${API_URL}/admin/crm-import/runs?limit=${limit}`);
  if (!res.ok) throw new Error('Не удалось загрузить журнал импортов');
  return res.json();
}

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { message?: string | string[] };
    const message = Array.isArray(body.message) ? body.message[0] : body.message;
    return message || fallback;
  } catch {
    return fallback;
  }
}

/** Скачать blob как файл (шаблон). */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
