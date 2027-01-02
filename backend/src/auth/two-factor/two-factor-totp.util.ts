import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'crypto';

/**
 * TOTP по RFC 6238 (HMAC-SHA1, 6 цифр, шаг 30 с) — то, что генерируют приложения-аутентификаторы
 * (Google Authenticator и др.). Секрет — base32 по RFC 4648.
 *
 * Реализация без сторонних библиотек: сервер работает на Node 20 в CommonJS,
 * а популярные TOTP-пакеты тянут ESM-only зависимости.
 */

export const TOTP_PERIOD_SECONDS = 30;
export const TOTP_DIGITS = 6;
/** ±1 шаг (30 с): код не отбрасывается из-за расхождения часов телефона и сервера. */
export const TOTP_TOLERANCE_STEPS = 1;
export const BACKUP_CODES_COUNT = 10;
/** Без похожих символов (0/O, 1/I/L): резервный код вводят руками, когда телефона с аутентификатором нет. */
const BACKUP_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const BACKUP_CODE_PART_LENGTH = 5;
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const SECRET_BYTES = 20;

// ---------- base32 (RFC 4648) ----------

export function base32Encode(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

/** null — в секрете недопустимые символы (файл испорчен или ключ не base32). */
export function base32Decode(input: string): Buffer | null {
  const cleaned = input.toUpperCase().replace(/\s+/g, '').replace(/=+$/, '');
  if (!cleaned || /[^A-Z2-7]/.test(cleaned)) return null;

  let bits = 0;
  let value = 0;
  const output: number[] = [];
  for (const char of cleaned) {
    value = (value << 5) | BASE32_ALPHABET.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(output);
}

// ---------- HOTP / TOTP (RFC 4226 / RFC 6238) ----------

function hotp(key: Buffer, counter: number, digits: number): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac('sha1', key).update(message).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    (digest[offset + 1] << 16) |
    (digest[offset + 2] << 8) |
    digest[offset + 3];
  return String(binary % 10 ** digits).padStart(digits, '0');
}

/** Код для заданного момента времени (unix, секунды). */
export function generateTotpCode(secret: string, epochSeconds: number): string {
  const key = base32Decode(secret);
  if (!key) throw new Error('Секрет TOTP не является корректным base32');
  const step = Math.floor(epochSeconds / TOTP_PERIOD_SECONDS);
  return hotp(key, step, TOTP_DIGITS);
}

/** Секрет для приложения-аутентификатора: 20 случайных байт (160 бит) в base32. */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(SECRET_BYTES));
}

/** otpauth:// URI — по нему приложение настраивается сканированием QR-кода. */
export function buildOtpauthUri(secret: string, accountName: string, issuer: string): string {
  const label = encodeURIComponent(issuer);
  const account = encodeURIComponent(accountName);
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  });
  return `otpauth://totp/${label}:${account}?${params.toString()}`;
}

/** Приводит ввод к 6 цифрам (пробелы и нецифровые символы игнорируются). */
export function normalizeTotpToken(token: string): string | null {
  const digits = token.replace(/\D/g, '');
  return digits.length === TOTP_DIGITS ? digits : null;
}

/**
 * Проверяет код TOTP. При совпадении возвращает шаг (30 с), на котором код действителен,
 * иначе null. Коды шагов ≤ afterStep не принимаются — защита от повтора уже использованного кода.
 */
export function verifyTotpCode(
  secret: string,
  token: string,
  afterStep: number,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): number | null {
  const normalized = normalizeTotpToken(token);
  if (!normalized) return null;
  const key = base32Decode(secret);
  if (!key) return null;

  const currentStep = Math.floor(nowSeconds / TOTP_PERIOD_SECONDS);
  const from = Math.max(currentStep - TOTP_TOLERANCE_STEPS, afterStep + 1);
  const to = currentStep + TOTP_TOLERANCE_STEPS;
  const expected = Buffer.from(normalized);
  for (let step = from; step <= to; step += 1) {
    // Сравнение за постоянное время: по скорости ответа нельзя угадать, сколько цифр совпало
    if (timingSafeEqual(Buffer.from(hotp(key, step, TOTP_DIGITS)), expected)) return step;
  }
  return null;
}

// ---------- резервные коды ----------

export function generateBackupCodes(count = BACKUP_CODES_COUNT): string[] {
  return Array.from({ length: count }, () => {
    let code = '';
    for (let i = 0; i < BACKUP_CODE_PART_LENGTH * 2; i += 1) {
      code += BACKUP_CODE_ALPHABET[randomInt(BACKUP_CODE_ALPHABET.length)];
    }
    return code;
  });
}

/** Резервный код без разделителей, в верхнем регистре; null — если длина не та. */
export function normalizeBackupCode(code: string): string | null {
  const normalized = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return normalized.length === BACKUP_CODE_PART_LENGTH * 2 ? normalized : null;
}

/** Резервные коды хранятся только в виде хешей (как refresh-токены). */
export function hashBackupCode(normalizedCode: string): string {
  return createHash('sha256').update(normalizedCode, 'utf8').digest('hex');
}

/** «ABCDE-FGHJK» — в таком виде коды показываются пользователю один раз при настройке. */
export function formatBackupCode(normalizedCode: string): string {
  return `${normalizedCode.slice(0, BACKUP_CODE_PART_LENGTH)}-${normalizedCode.slice(BACKUP_CODE_PART_LENGTH)}`;
}
