import type { LoginEvent, LoginEventMethod } from '@/shared/api/admin-auth-settings';
import { ROLES_CONFIG } from '@/shared/config/admin-roles';

export function roleLabel(role: string): string {
  return ROLES_CONFIG.find((item) => item.id === role)?.label ?? role;
}

export const LOGIN_METHOD_LABELS: Record<LoginEventMethod, string> = {
  PASSWORD: 'Пароль',
  REGISTER: 'Регистрация',
  YANDEX: 'Яндекс ID',
  SBER: 'Сбер ID',
};

/** Причины неудач — те же коды, что пишет бэкенд (LoginFailureReason). */
const LOGIN_FAILURE_LABELS: Record<string, string> = {
  INVALID_CREDENTIALS: 'Неверный email или пароль',
  ACCOUNT_DISABLED: 'Учётная запись отключена',
  OAUTH_ERROR: 'Ошибка внешнего сервиса входа',
  TWO_FACTOR_INVALID_CODE: 'Неверный код 2FA',
  TWO_FACTOR_EXPIRED: 'Заявка 2FA истекла',
  TWO_FACTOR_TOO_MANY_ATTEMPTS: 'Слишком много попыток 2FA',
  TWO_FACTOR_NOT_CONFIGURED: '2FA не настроена',
};

export function loginFailureLabel(reason: string | null): string {
  if (!reason) return '';
  return LOGIN_FAILURE_LABELS[reason] ?? reason;
}

export function loginEventOutcome(event: Pick<LoginEvent, 'success' | 'failureReason'>): string {
  return event.success ? 'Успешно' : loginFailureLabel(event.failureReason);
}

export function formatLoginDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
