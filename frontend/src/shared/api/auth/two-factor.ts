import { apiFetch } from '@/shared/lib/api-fetch';
import {
  type TokenLoginPayload,
  getApiBaseUrl,
  getStoredAccessToken,
} from '@/shared/lib/auth-session';
import { nestMessageFromBody } from '@/shared/lib/nest-error-message';

/** Пароль (или OAuth) принят, сессия не выдана: нужно подтвердить или настроить 2FA. */
export interface TwoFactorLoginStep {
  challengeToken: string;
  /** true — 2FA обязательна для роли, но ещё не настроена: настройка проходит при входе */
  enrollment: boolean;
}

export interface TwoFactorSetupInfo {
  /** otpauth:// URI для QR-кода */
  otpauthUri: string;
  /** Секрет для ручного ввода в приложение */
  manualKey: string;
  accountName: string;
  issuer: string;
}

export interface TwoFactorStatus {
  enabled: boolean;
  /** Настройка начата, но не подтверждена кодом */
  setupPending: boolean;
  backupCodesRemaining: number;
  enabledAt: string | null;
  /** Роль пользователя в списке обязательных — без 2FA вход невозможен */
  requiredForRole: boolean;
}

export type TwoFactorLoginPayload = TokenLoginPayload & { backupCodes?: string[] };

/** Тело запроса шага 2FA: токен заявки и код (из приложения или резервный). */
type TwoFactorChallengeBody = Pick<TwoFactorLoginStep, 'challengeToken'> & { code: string };

/** Причины, после которых продолжить шаг 2FA нельзя — нужно входить заново. */
const TERMINAL_REASONS = new Set([
  'TWO_FACTOR_EXPIRED',
  'TWO_FACTOR_TOO_MANY_ATTEMPTS',
  'TWO_FACTOR_NOT_CONFIGURED',
]);

export class TwoFactorApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly reason?: string
  ) {
    super(message);
    this.name = 'TwoFactorApiError';
  }

  /** Заявка истекла или исчерпана: показываем кнопку «Войти заново», а не поле для повтора. */
  get isTerminal(): boolean {
    return !!this.reason && TERMINAL_REASONS.has(this.reason);
  }
}

function authHeaders(): Record<string, string> {
  const token = getStoredAccessToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function readError(res: Response, fallback: string): Promise<TwoFactorApiError> {
  const body = await res.json().catch(() => ({}));
  const reason =
    body && typeof body === 'object' && typeof (body as { reason?: unknown }).reason === 'string'
      ? (body as { reason: string }).reason
      : undefined;
  return new TwoFactorApiError(nestMessageFromBody(body) || fallback, res.status, reason);
}

function readStep(data: unknown): TwoFactorLoginStep | null {
  if (!data || typeof data !== 'object') return null;
  const step = data as {
    twoFactorRequired?: unknown;
    challengeToken?: unknown;
    enrollment?: unknown;
  };
  if (step.twoFactorRequired !== true || typeof step.challengeToken !== 'string') return null;
  return { challengeToken: step.challengeToken, enrollment: step.enrollment === true };
}

/**
 * Ответ /auth/login и OAuth-переходов: либо сессия, либо шаг 2FA.
 * Возвращает null, если в ответе нет ни того, ни другого (некорректный ответ сервера).
 */
export function parseLoginResponse(
  data: unknown
):
  | { kind: 'session'; payload: TwoFactorLoginPayload }
  | { kind: 'twoFactor'; step: TwoFactorLoginStep }
  | null {
  const step = readStep(data);
  if (step) return { kind: 'twoFactor', step };
  const session = data as { access_token?: unknown; user?: unknown } | null;
  if (session && typeof session.access_token === 'string' && session.user) {
    return { kind: 'session', payload: data as TwoFactorLoginPayload };
  }
  return null;
}

// ---------- Шаг входа ----------

export async function verifyTwoFactorChallenge(
  body: TwoFactorChallengeBody
): Promise<TwoFactorLoginPayload> {
  const res = await apiFetch(`${getApiBaseUrl()}/auth/2fa/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await readError(res, 'Не удалось подтвердить вход');
  return res.json();
}

export async function startTwoFactorEnrollment(
  challengeToken: string
): Promise<TwoFactorSetupInfo> {
  const res = await apiFetch(`${getApiBaseUrl()}/auth/2fa/enrollment/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ challengeToken }),
  });
  if (!res.ok) throw await readError(res, 'Не удалось начать настройку');
  return res.json();
}

export async function completeTwoFactorEnrollment(
  body: TwoFactorChallengeBody
): Promise<TwoFactorLoginPayload & { backupCodes: string[] }> {
  const res = await apiFetch(`${getApiBaseUrl()}/auth/2fa/enrollment/complete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await readError(res, 'Не удалось завершить настройку');
  return res.json();
}

// ---------- Своя 2FA (в профиле) ----------

export async function getTwoFactorStatus(): Promise<TwoFactorStatus> {
  const res = await apiFetch(`${getApiBaseUrl()}/auth/2fa/status`, { headers: authHeaders() });
  if (!res.ok)
    throw await readError(res, 'Не удалось загрузить состояние двухфакторной аутентификации');
  return res.json();
}

export async function startTwoFactorSetup(): Promise<TwoFactorSetupInfo> {
  const res = await apiFetch(`${getApiBaseUrl()}/auth/2fa/setup`, {
    method: 'POST',
    headers: authHeaders(),
  });
  if (!res.ok) throw await readError(res, 'Не удалось начать подключение');
  return res.json();
}

export async function confirmTwoFactorSetup(code: string): Promise<{ backupCodes: string[] }> {
  const res = await apiFetch(`${getApiBaseUrl()}/auth/2fa/setup/confirm`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ code }),
  });
  if (!res.ok) throw await readError(res, 'Не удалось включить двухфакторную аутентификацию');
  return res.json();
}

export async function disableTwoFactor(code: string): Promise<void> {
  const res = await apiFetch(`${getApiBaseUrl()}/auth/2fa/disable`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ code }),
  });
  if (!res.ok) throw await readError(res, 'Не удалось отключить двухфакторную аутентификацию');
}

export async function regenerateTwoFactorBackupCodes(
  code: string
): Promise<{ backupCodes: string[] }> {
  const res = await apiFetch(`${getApiBaseUrl()}/auth/2fa/backup-codes/regenerate`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ code }),
  });
  if (!res.ok) throw await readError(res, 'Не удалось выпустить новые резервные коды');
  return res.json();
}
