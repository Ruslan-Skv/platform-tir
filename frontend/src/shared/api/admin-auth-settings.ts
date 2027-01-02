import { apiFetch } from '@/shared/lib/api-fetch';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

export interface AdminAuthSettings {
  id: string;
  sberAuthEnabled: boolean;
  /** Роли, для которых вход без 2FA невозможен */
  twoFactorRequiredRoles: string[];
  updatedAt?: string | null;
}

export interface TwoFactorUserState {
  userId: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  role: string;
  enabled: boolean;
  /** Настройка начата, но не подтверждена кодом */
  setupPending: boolean;
  enabledAt: string | null;
  lastUsedAt: string | null;
  backupCodesRemaining: number;
  /** Роль сотрудника в списке обязательных */
  requiredForRole: boolean;
}

export interface AdminAuthSecurityState {
  twoFactorRequiredRoles: string[];
  roles: string[];
  users: TwoFactorUserState[];
  loginEventRetentionDays: number;
}

export type LoginEventMethod = 'PASSWORD' | 'REGISTER' | 'YANDEX' | 'SBER';

export interface LoginEvent {
  id: string;
  userId: string | null;
  email: string | null;
  method: LoginEventMethod;
  success: boolean;
  failureReason: string | null;
  twoFactor: boolean;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
}

export interface LoginEventsResponse {
  items: LoginEvent[];
  total: number;
  page: number;
  pageSize: number;
}

export interface LoginEventsParams {
  page: number;
  pageSize: number;
  search?: string;
  success?: boolean;
  method?: LoginEventMethod;
}

function getAdminAuthHeaders(): HeadersInit {
  if (typeof window === 'undefined') return { 'Content-Type': 'application/json' };
  const token = localStorage.getItem('admin_token') || localStorage.getItem('user_token');
  const headers: HeadersInit = { 'Content-Type': 'application/json' };
  if (token) {
    (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  const err = await res.json().catch(() => ({}));
  const message = err?.message;
  if (typeof message === 'string' && message) return message;
  if (Array.isArray(err?.message) && err.message.length) return err.message.join(', ');
  return fallback;
}

export async function getAdminAuthSettings(): Promise<AdminAuthSettings> {
  const res = await apiFetch(`${API_URL}/admin/auth-settings`, {
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) throw new Error('Не удалось загрузить настройки авторизации');
  return res.json();
}

export async function updateAdminAuthSettings(
  data: Partial<Pick<AdminAuthSettings, 'sberAuthEnabled' | 'twoFactorRequiredRoles'>>
): Promise<AdminAuthSettings> {
  const res = await apiFetch(`${API_URL}/admin/auth-settings`, {
    method: 'PATCH',
    headers: getAdminAuthHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res, 'Не удалось сохранить настройки'));
  return res.json();
}

export async function getAdminAuthSecurity(): Promise<AdminAuthSecurityState> {
  const res = await apiFetch(`${API_URL}/admin/auth-settings/security`, {
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok)
    throw new Error(await readErrorMessage(res, 'Не удалось загрузить состояние безопасности'));
  return res.json();
}

export async function getAdminLoginEvents(params: LoginEventsParams): Promise<LoginEventsResponse> {
  const query = new URLSearchParams({
    page: String(params.page),
    pageSize: String(params.pageSize),
  });
  if (params.search?.trim()) query.set('search', params.search.trim());
  if (params.success !== undefined) query.set('success', String(params.success));
  if (params.method) query.set('method', params.method);

  const res = await apiFetch(`${API_URL}/admin/auth-settings/login-events?${query.toString()}`, {
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res, 'Не удалось загрузить журнал входов'));
  return res.json();
}

export async function resetUserTwoFactor(
  userId: string
): Promise<{ userId: string; wasEnabled: boolean }> {
  const res = await apiFetch(
    `${API_URL}/admin/auth-settings/users/${encodeURIComponent(userId)}/two-factor/reset`,
    {
      method: 'POST',
      headers: getAdminAuthHeaders(),
    }
  );
  if (!res.ok)
    throw new Error(
      await readErrorMessage(res, 'Не удалось сбросить двухфакторную аутентификацию')
    );
  return res.json();
}
