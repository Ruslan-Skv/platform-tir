import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'crypto';

/** Версия формата хранения: «v1:<iv>:<tag>:<ciphertext>» (все части — base64url). */
const PAYLOAD_PREFIX = 'v1';
const SALT = 'platform-tir:two-factor-secret';
const INFO = 'totp-secret';
const KEY_BYTES = 32;
const IV_BYTES = 12;

/** Ключ шифрования — HKDF от секретного материала: один и тот же секрет не используется в двух ролях. */
export function deriveTwoFactorKey(secretMaterial: string): Buffer {
  return Buffer.from(hkdfSync('sha256', secretMaterial, SALT, INFO, KEY_BYTES));
}

export function encryptTwoFactorSecret(plain: string, key: Buffer): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    PAYLOAD_PREFIX,
    iv.toString('base64url'),
    tag.toString('base64url'),
    ciphertext.toString('base64url'),
  ].join(':');
}

/** null — формат не распознан или ключ не тот (секрет нельзя расшифровать → пользователю нужно настроить 2FA заново). */
export function decryptTwoFactorSecret(payload: string, key: Buffer): string | null {
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== PAYLOAD_PREFIX) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(parts[1], 'base64url'));
    decipher.setAuthTag(Buffer.from(parts[2], 'base64url'));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(parts[3], 'base64url')),
      decipher.final(),
    ]);
    return plain.toString('utf8');
  } catch {
    return null;
  }
}

/**
 * Шифрование секретов TOTP (AES-256-GCM). Ключ — TWO_FACTOR_ENCRYPTION_KEY; если переменная не задана,
 * ключ выводится из JWT_SECRET. Смена секретного материала делает сохранённые секреты нечитаемыми:
 * пользователи увидят просьбу настроить 2FA заново.
 */
@Injectable()
export class TwoFactorCryptoService {
  private readonly key: Buffer;

  constructor(config: ConfigService) {
    const material =
      config.get<string>('TWO_FACTOR_ENCRYPTION_KEY')?.trim() ||
      config.get<string>('JWT_SECRET')?.trim() ||
      '';
    if (!material) {
      throw new Error(
        'Не задан TWO_FACTOR_ENCRYPTION_KEY или JWT_SECRET: некому зашифровать секреты 2FA',
      );
    }
    this.key = deriveTwoFactorKey(material);
  }

  encrypt(plain: string): string {
    return encryptTwoFactorSecret(plain, this.key);
  }

  decrypt(payload: string): string | null {
    return decryptTwoFactorSecret(payload, this.key);
  }
}
