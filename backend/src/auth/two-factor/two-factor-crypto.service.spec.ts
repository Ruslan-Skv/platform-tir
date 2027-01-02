import { ConfigService } from '@nestjs/config';
import {
  TwoFactorCryptoService,
  decryptTwoFactorSecret,
  deriveTwoFactorKey,
  encryptTwoFactorSecret,
} from './two-factor-crypto.service';

function makeConfig(values: Record<string, string | undefined>): ConfigService {
  return { get: (key: string) => values[key] } as unknown as ConfigService;
}

describe('two-factor-crypto', () => {
  it('шифрует и расшифровывает секрет одним ключом', () => {
    const key = deriveTwoFactorKey('secret-a');
    const payload = encryptTwoFactorSecret('JBSWY3DPEHPK3PXP', key);
    expect(payload.startsWith('v1:')).toBe(true);
    expect(payload).not.toContain('JBSWY3DPEHPK3PXP');
    expect(decryptTwoFactorSecret(payload, key)).toBe('JBSWY3DPEHPK3PXP');
  });

  it('каждое шифрование даёт новый шифртекст (случайный IV)', () => {
    const key = deriveTwoFactorKey('secret-a');
    expect(encryptTwoFactorSecret('same', key)).not.toBe(encryptTwoFactorSecret('same', key));
  });

  it('чужой ключ и повреждённый формат дают null, а не исключение', () => {
    const payload = encryptTwoFactorSecret('secret', deriveTwoFactorKey('secret-a'));
    expect(decryptTwoFactorSecret(payload, deriveTwoFactorKey('secret-b'))).toBeNull();
    expect(decryptTwoFactorSecret('v2:a:b:c', deriveTwoFactorKey('secret-a'))).toBeNull();
    expect(decryptTwoFactorSecret('not-a-payload', deriveTwoFactorKey('secret-a'))).toBeNull();
    expect(decryptTwoFactorSecret('v1:only:three', deriveTwoFactorKey('secret-a'))).toBeNull();
  });

  it('разный секретный материал даёт разные ключи', () => {
    expect(deriveTwoFactorKey('a').equals(deriveTwoFactorKey('b'))).toBe(false);
    expect(deriveTwoFactorKey('a')).toHaveLength(32);
  });
});

describe('TwoFactorCryptoService', () => {
  it('использует TWO_FACTOR_ENCRYPTION_KEY, если она задана, иначе JWT_SECRET', () => {
    const explicit = new TwoFactorCryptoService(
      makeConfig({ TWO_FACTOR_ENCRYPTION_KEY: 'dedicated', JWT_SECRET: 'jwt' }),
    );
    const fromJwt = new TwoFactorCryptoService(makeConfig({ JWT_SECRET: 'jwt' }));
    expect(explicit.decrypt(explicit.encrypt('abc'))).toBe('abc');
    expect(fromJwt.decrypt(fromJwt.encrypt('abc'))).toBe('abc');
    expect(explicit.decrypt(fromJwt.encrypt('abc'))).toBeNull();
  });

  it('без секретного материала не запускается', () => {
    expect(() => new TwoFactorCryptoService(makeConfig({}))).toThrow('JWT_SECRET');
  });
});
