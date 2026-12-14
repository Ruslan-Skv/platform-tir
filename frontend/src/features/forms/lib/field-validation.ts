import { digitsOnlyPhone, normalizePhoneDigits } from '@/shared/lib/phone';

/** Обязательное поле: пустое (или из одних пробелов) — ошибка с текстом emptyMessage */
export function getRequiredError(value: string, emptyMessage: string): string | null {
  return value.trim() ? null : emptyMessage;
}

/** Обязательное имя: любое непустое — короткие и однобуквенные имена тоже имена */
export function getNameError(name: string): string | null {
  return getRequiredError(name, 'Укажите имя');
}

/**
 * Телефон верен, если из него складывается российский номер (11 цифр с 7 или 8, либо
 * 10 цифр без кода страны) — пробелы, скобки и тире не в счёт.
 */
export function getPhoneError(phone: string): string | null {
  const digits = digitsOnlyPhone(phone);

  if (digits.length === 0) return 'Укажите номер телефона';
  if (normalizePhoneDigits(phone)) return null;
  if (digits.length < 10) return 'Номер введён не полностью';
  if (digits.length > 11) return 'В номере лишние цифры';
  return 'Номер должен начинаться с +7 или 8';
}

/** Необязательный телефон: пустой — в порядке, заполненный проверяется как обязательный */
export function getOptionalPhoneError(phone: string): string | null {
  return digitsOnlyPhone(phone) ? getPhoneError(phone) : null;
}

/** «что-то@что-то.что-то» без пробелов — для формы достаточно отличить настоящий адрес от опечатки */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Обязательный email: пустой и с опечаткой — разные подсказки */
export function getEmailError(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) return 'Укажите email';
  return EMAIL_RE.test(trimmed) ? null : 'Похоже, в адресе опечатка — проверьте email';
}

/** Необязательный email: пустой — в порядке, заполненный проверяется как обязательный */
export function getOptionalEmailError(email: string): string | null {
  return email.trim() ? getEmailError(email) : null;
}
