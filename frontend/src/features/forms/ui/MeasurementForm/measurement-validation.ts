import { digitsOnlyPhone, normalizePhoneDigits } from '@/shared/lib/phone';

/** Обязательное имя: любое непустое — короткие и однобуквенные имена тоже имена */
export function getNameError(name: string): string | null {
  return name.trim() ? null : 'Укажите имя';
}

/** Обязательный адрес: любой непустой */
export function getAddressError(address: string): string | null {
  return address.trim() ? null : 'Укажите адрес объекта';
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
