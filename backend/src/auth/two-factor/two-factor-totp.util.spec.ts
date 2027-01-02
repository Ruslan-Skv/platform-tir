import {
  BACKUP_CODES_COUNT,
  base32Decode,
  base32Encode,
  buildOtpauthUri,
  formatBackupCode,
  generateBackupCodes,
  generateTotpCode,
  generateTotpSecret,
  hashBackupCode,
  normalizeBackupCode,
  normalizeTotpToken,
  TOTP_PERIOD_SECONDS,
  verifyTotpCode,
} from './two-factor-totp.util';

const currentStep = () => Math.floor(Date.now() / 1000 / TOTP_PERIOD_SECONDS);

/** Проверки привязаны к текущему шагу: если за время проверки сменился шаг — повторяем. */
function withinStep<T>(run: () => T): T {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const before = currentStep();
    const result = run();
    if (currentStep() === before) return result;
  }
  return run();
}

describe('two-factor-totp.util', () => {
  describe('base32 (RFC 4648)', () => {
    it('кодирует тест-векторы RFC', () => {
      expect(base32Encode(Buffer.from('f', 'ascii'))).toBe('MY');
      expect(base32Encode(Buffer.from('fo', 'ascii'))).toBe('MZXQ');
      expect(base32Encode(Buffer.from('foo', 'ascii'))).toBe('MZXW6');
      expect(base32Encode(Buffer.from('foob', 'ascii'))).toBe('MZXW6YQ');
      expect(base32Encode(Buffer.from('fooba', 'ascii'))).toBe('MZXW6YTB');
      expect(base32Encode(Buffer.from('foobar', 'ascii'))).toBe('MZXW6YTBOI');
    });

    it('декодирует с паддингом, пробелами и нижним регистром; roundtrip с генерацией секрета', () => {
      expect(base32Decode('MZXW6YTBOI======')?.toString('ascii')).toBe('foobar');
      expect(base32Decode('mzxw 6ytb oi')?.toString('ascii')).toBe('foobar');
      const secret = generateTotpSecret();
      expect(base32Decode(secret)!.equals(base32Decode(secret.toLowerCase())!)).toBe(true);
      expect(base32Decode(secret)).toHaveLength(20);
    });

    it('недопустимые символы → null', () => {
      expect(base32Decode('ABC1')).toBeNull();
      expect(base32Decode('')).toBeNull();
      expect(base32Decode('你好')).toBeNull();
    });
  });

  describe('generateTotpSecret', () => {
    it('возвращает base32-секрет 160 бит (32 символа) и каждый раз новый', () => {
      const a = generateTotpSecret();
      const b = generateTotpSecret();
      expect(a).toMatch(/^[A-Z2-7]{32}$/);
      expect(a).not.toBe(b);
    });
  });

  describe('buildOtpauthUri', () => {
    it('строит otpauth:// с секретом, аккаунтом и издателем', () => {
      const secret = generateTotpSecret();
      const uri = new URL(buildOtpauthUri(secret, 'user@example.com', 'Платформа ТИР'));
      expect(uri.protocol).toBe('otpauth:');
      expect(uri.host).toBe('totp');
      expect(decodeURIComponent(uri.pathname)).toBe('/Платформа ТИР:user@example.com');
      expect(uri.searchParams.get('secret')).toBe(secret);
      expect(uri.searchParams.get('issuer')).toBe('Платформа ТИР');
      expect(uri.searchParams.get('period')).toBe('30');
      expect(uri.searchParams.get('digits')).toBe('6');
    });
  });

  describe('TOTP по RFC 4226 / RFC 6238 (тест-векторы RFC)', () => {
    // Секрет из RFC: ASCII "12345678901234567890" → base32 GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ
    const rfcSecret = base32Encode(Buffer.from('12345678901234567890', 'ascii'));

    it('HOTP: счётчики 0–9 дают коды из RFC 4226 (через TOTP на шагах 0–9)', () => {
      expect(rfcSecret).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
      const expected = [
        755224, 287082, 359152, 969429, 338314, 254676, 287922, 162583, 399871, 520489,
      ];
      expected.forEach((code, counter) => {
        expect(generateTotpCode(rfcSecret, counter * TOTP_PERIOD_SECONDS)).toBe(String(code));
      });
    });

    it('TOTP: первые 6 цифр совпадают с 8-значными кодами RFC 6238 (SHA1)', () => {
      const vectors: Array<[number, string]> = [
        [59, '94287082'],
        [1111111109, '07081804'],
        [1234567890, '89005924'],
        [2000000000, '69279037'],
        [20000000000, '65353130'],
      ];
      for (const [epoch, eightDigits] of vectors) {
        expect(generateTotpCode(rfcSecret, epoch)).toBe(eightDigits.slice(2));
      }
    });
  });

  describe('verifyTotpCode', () => {
    it('принимает код текущего шага и возвращает этот шаг', () => {
      const secret = generateTotpSecret();
      expect(
        withinStep(() => {
          const step = currentStep();
          return verifyTotpCode(secret, generateTotpCode(secret, Date.now() / 1000), 0) === step;
        }),
      ).toBe(true);
    });

    it('допускает расхождение часов на ±1 шаг, но не дальше', () => {
      const secret = generateTotpSecret();
      const now = 1_700_000_000; // фиксированное время: шаг = 56666666
      const step = Math.floor(now / TOTP_PERIOD_SECONDS);
      const at = (s: number) => generateTotpCode(secret, s * TOTP_PERIOD_SECONDS);
      expect(verifyTotpCode(secret, at(step - 1), 0, now)).toBe(step - 1);
      expect(verifyTotpCode(secret, at(step + 1), 0, now)).toBe(step + 1);
      expect(verifyTotpCode(secret, at(step), 0, now)).toBe(step);
      expect(verifyTotpCode(secret, at(step - 2), 0, now)).toBeNull();
      expect(verifyTotpCode(secret, at(step + 2), 0, now)).toBeNull();
    });

    it('не принимает повторно код уже использованного шага', () => {
      const secret = generateTotpSecret();
      const now = 1_700_000_000;
      const step = Math.floor(now / TOTP_PERIOD_SECONDS);
      const token = generateTotpCode(secret, now);
      const matched = verifyTotpCode(secret, token, 0, now);
      expect(matched).toBe(step);
      // Тот же код и любой более ранний с afterStep = matched отклоняются
      expect(verifyTotpCode(secret, token, matched!, now)).toBeNull();
      expect(
        verifyTotpCode(secret, generateTotpCode(secret, (step - 1) * 30), matched!, now),
      ).toBeNull();
      // Код следующего шага всё ещё принимается
      expect(verifyTotpCode(secret, generateTotpCode(secret, (step + 1) * 30), matched!, now)).toBe(
        step + 1,
      );
    });

    it('не принимает чужой секрет', () => {
      const now = 1_700_000_000;
      const token = generateTotpCode(generateTotpSecret(), now);
      expect(verifyTotpCode(generateTotpSecret(), token, 0, now)).toBeNull();
    });

    it('игнорирует пробелы в вводе, но не принимает не-цифры и другую длину', () => {
      const secret = generateTotpSecret();
      const now = 1_700_000_000;
      const token = generateTotpCode(secret, now);
      expect(normalizeTotpToken(`${token.slice(0, 3)} ${token.slice(3)}`)).toBe(token);
      expect(verifyTotpCode(secret, 'abc', 0, now)).toBeNull();
      expect(verifyTotpCode(secret, '12345', 0, now)).toBeNull();
      expect(verifyTotpCode(secret, '1234567', 0, now)).toBeNull();
    });
  });

  describe('резервные коды', () => {
    it('генерирует уникальные коды без похожих символов', () => {
      const codes = generateBackupCodes();
      expect(codes).toHaveLength(BACKUP_CODES_COUNT);
      expect(new Set(codes).size).toBe(BACKUP_CODES_COUNT);
      for (const code of codes) {
        expect(code).toMatch(/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}$/);
      }
    });

    it('нормализует ввод и форматирует для показа', () => {
      const code = generateBackupCodes()[0];
      expect(normalizeBackupCode(formatBackupCode(code).toLowerCase())).toBe(code);
      expect(normalizeBackupCode(`${code.slice(0, 4)} ${code.slice(4)}`)).toBe(code);
      expect(normalizeBackupCode('short')).toBeNull();
      expect(formatBackupCode('ABCDEFGHJK')).toBe('ABCDE-FGHJK');
    });

    it('хеширует код детерминированно: 64 hex', () => {
      expect(hashBackupCode('ABCDEFGHJK')).toMatch(/^[0-9a-f]{64}$/);
      expect(hashBackupCode('ABCDEFGHJK')).toBe(hashBackupCode('ABCDEFGHJK'));
      expect(hashBackupCode('ABCDEFGHJK')).not.toBe(hashBackupCode('ABCDEFGHJL'));
    });
  });
});
