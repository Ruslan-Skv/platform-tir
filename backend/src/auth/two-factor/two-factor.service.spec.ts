import { BadRequestException, ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthLoginMethod, AuthTwoFactorChallengeKind } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuthSettingsService } from '../auth-settings.service';
import { LoginFailureReason } from '../login-audit/login-audit.service';
import { TwoFactorCryptoService } from './two-factor-crypto.service';
import {
  formatBackupCode,
  generateBackupCodes,
  generateTotpCode,
  generateTotpSecret,
  hashBackupCode,
} from './two-factor-totp.util';
import { TwoFactorFlowError, TwoFactorService } from './two-factor.service';

const encrypt = (plain: string) =>
  new TwoFactorCryptoService({ get: () => 'jwt-secret' } as unknown as ConfigService).encrypt(
    plain,
  );

describe('TwoFactorService', () => {
  let service: TwoFactorService;

  const mockPrisma = {
    userTwoFactor: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    authTwoFactorChallenge: {
      findUnique: jest.fn(),
      create: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    user: { findUnique: jest.fn(), findMany: jest.fn() },
    userRefreshToken: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    $transaction: jest.fn(),
    $executeRaw: jest.fn(),
  };

  const mockAuthSettings = { getTwoFactorRequiredRoles: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.$transaction.mockImplementation((ops) =>
      Array.isArray(ops)
        ? Promise.all(ops.map((op) => (typeof op === 'function' ? op() : op)))
        : Promise.resolve(ops),
    );
    service = new TwoFactorService(
      mockPrisma as unknown as PrismaService,
      new TwoFactorCryptoService({ get: () => 'jwt-secret' } as unknown as ConfigService),
      mockAuthSettings as unknown as AuthSettingsService,
      { get: () => undefined } as unknown as ConfigService,
    );
  });

  /** Пользователь с включённой 2FA и действующим кодом приложения. */
  function arrangeEnabled() {
    const secret = generateTotpSecret();
    mockPrisma.userTwoFactor.findUnique.mockResolvedValue({
      id: 'tf1',
      userId: 'u1',
      secret: encrypt(secret),
      lastUsedStep: 0,
      backupCodes: [],
      enabledAt: new Date('2026-01-01'),
    });
    return { secret, token: generateTotpCode(secret, Date.now() / 1000) };
  }

  describe('resolveLoginRequirement', () => {
    it('включённая 2FA → заявка VERIFY', async () => {
      mockPrisma.userTwoFactor.findUnique.mockResolvedValue({ enabledAt: new Date() });
      expect(await service.resolveLoginRequirement('u1', 'USER')).toBe(
        AuthTwoFactorChallengeKind.VERIFY,
      );
      expect(mockAuthSettings.getTwoFactorRequiredRoles).not.toHaveBeenCalled();
    });

    it('2FA не включена, но обязательна для роли → заявка ENROLL', async () => {
      mockPrisma.userTwoFactor.findUnique.mockResolvedValue(null);
      mockAuthSettings.getTwoFactorRequiredRoles.mockResolvedValue(['SUPER_ADMIN', 'ADMIN']);
      expect(await service.resolveLoginRequirement('u1', 'ADMIN')).toBe(
        AuthTwoFactorChallengeKind.ENROLL,
      );
    });

    it('не включена и не обязательна → обычный вход', async () => {
      mockPrisma.userTwoFactor.findUnique.mockResolvedValue({ enabledAt: null });
      mockAuthSettings.getTwoFactorRequiredRoles.mockResolvedValue(['SUPER_ADMIN']);
      expect(await service.resolveLoginRequirement('u1', 'MANAGER')).toBeNull();
    });
  });

  describe('consumeCodeForLogin', () => {
    it('код приложения принят: шаг записывается атомарным обновлением', async () => {
      const { token } = arrangeEnabled();
      mockPrisma.$executeRaw.mockResolvedValue(1);
      await expect(service.consumeCodeForLogin('u1', token)).resolves.toEqual({
        viaBackupCode: false,
      });
      expect(mockPrisma.$executeRaw).toHaveBeenCalledTimes(1);
      expect(mockPrisma.$executeRaw.mock.calls[0][0].join('?')).toContain('"lastUsedStep"');
    });

    it('код уже использован (параллельный запрос) → отказ', async () => {
      const { token } = arrangeEnabled();
      mockPrisma.$executeRaw.mockResolvedValue(0);
      await expect(service.consumeCodeForLogin('u1', token)).rejects.toThrow(TwoFactorFlowError);
    });

    it('резервный код: расходуется через array_remove', async () => {
      arrangeEnabled();
      const backupCode = generateBackupCodes()[0];
      mockPrisma.userTwoFactor.findUnique.mockResolvedValue({
        id: 'tf1',
        userId: 'u1',
        secret: encrypt(generateTotpSecret()),
        lastUsedStep: 0,
        backupCodes: [hashBackupCode(backupCode)],
        enabledAt: new Date(),
      });
      mockPrisma.$executeRaw.mockResolvedValue(1);
      await expect(
        service.consumeCodeForLogin('u1', formatBackupCode(backupCode).toLowerCase()),
      ).resolves.toEqual({ viaBackupCode: true });
      expect(mockPrisma.$executeRaw).toHaveBeenCalledTimes(1);
      expect(mockPrisma.$executeRaw.mock.calls[0][0].join('?')).toContain('array_remove');
    });

    it('неверный код и неверный резервный код → TWO_FACTOR_INVALID_CODE', async () => {
      arrangeEnabled();
      mockPrisma.$executeRaw.mockResolvedValue(0);
      await expect(service.consumeCodeForLogin('u1', '000000')).rejects.toMatchObject({
        reason: LoginFailureReason.TWO_FACTOR_INVALID_CODE,
      });
      await expect(service.consumeCodeForLogin('u1', 'ZZZZZ-ZZZZZ')).rejects.toMatchObject({
        reason: LoginFailureReason.TWO_FACTOR_INVALID_CODE,
      });
    });

    it('2FA не включена → TWO_FACTOR_NOT_CONFIGURED', async () => {
      mockPrisma.userTwoFactor.findUnique.mockResolvedValue(null);
      await expect(service.consumeCodeForLogin('u1', '123456')).rejects.toMatchObject({
        reason: LoginFailureReason.TWO_FACTOR_NOT_CONFIGURED,
      });
    });
  });

  describe('confirmSetup', () => {
    it('код из приложения подтверждает настройку: 2FA включена, 10 резервных кодов', async () => {
      const secret = generateTotpSecret();
      mockPrisma.userTwoFactor.findUnique.mockResolvedValue({
        userId: 'u1',
        secret: encrypt(secret),
        enabledAt: null,
      });
      const codes = await service.confirmSetup('u1', generateTotpCode(secret, Date.now() / 1000));
      expect(codes).toHaveLength(10);
      for (const code of codes)
        expect(code).toMatch(/^[23456789A-HJ-NP-Z]{5}-[23456789A-HJ-NP-Z]{5}$/);
      const [args] = mockPrisma.userTwoFactor.update.mock.calls;
      expect(args[0].where).toEqual({ userId: 'u1' });
      expect(args[0].data.enabledAt).toBeInstanceOf(Date);
      expect(args[0].data.backupCodes).toHaveLength(10);
      // Хранятся хеши, а не сами коды
      for (const hash of args[0].data.backupCodes) expect(hash).toMatch(/^[0-9a-f]{64}$/);
    });

    it('неверный код → TWO_FACTOR_INVALID_CODE, 2FA остаётся выключенной', async () => {
      mockPrisma.userTwoFactor.findUnique.mockResolvedValue({
        userId: 'u1',
        secret: encrypt(generateTotpSecret()),
        enabledAt: null,
      });
      await expect(service.confirmSetup('u1', '000000')).rejects.toMatchObject({
        reason: LoginFailureReason.TWO_FACTOR_INVALID_CODE,
      });
      expect(mockPrisma.userTwoFactor.update).not.toHaveBeenCalled();
    });

    it('без начатой настройки → BadRequest; уже включена → Conflict', async () => {
      mockPrisma.userTwoFactor.findUnique.mockResolvedValue(null);
      await expect(service.confirmSetup('u1', '123456')).rejects.toThrow(BadRequestException);
      mockPrisma.userTwoFactor.findUnique.mockResolvedValue({ enabledAt: new Date() });
      await expect(service.confirmSetup('u1', '123456')).rejects.toThrow(ConflictException);
    });
  });

  describe('takeChallenge', () => {
    it('активная заявка ожидаемого типа → ok', async () => {
      mockPrisma.authTwoFactorChallenge.findUnique.mockResolvedValue({
        id: 'c1',
        kind: 'VERIFY',
        consumedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        attempts: 0,
      });
      const result = await service.takeChallenge('token', AuthTwoFactorChallengeKind.VERIFY);
      expect(result.ok).toBe(true);
    });

    it('нет заявки или другой тип → EXPIRED без данных заявки', async () => {
      mockPrisma.authTwoFactorChallenge.findUnique.mockResolvedValue(null);
      expect(await service.takeChallenge('token', AuthTwoFactorChallengeKind.VERIFY)).toEqual({
        ok: false,
        reason: LoginFailureReason.TWO_FACTOR_EXPIRED,
        challenge: null,
      });
      mockPrisma.authTwoFactorChallenge.findUnique.mockResolvedValue({ id: 'c1', kind: 'ENROLL' });
      expect(await service.takeChallenge('token', AuthTwoFactorChallengeKind.VERIFY)).toEqual({
        ok: false,
        reason: LoginFailureReason.TWO_FACTOR_EXPIRED,
        challenge: null,
      });
    });

    it('закрытая (выполнена или заменена) и истёкшая заявка → EXPIRED; удаляется уборкой, а не здесь', async () => {
      const closed = {
        id: 'c1',
        userId: 'u1',
        kind: 'VERIFY',
        expiresAt: new Date(Date.now() + 60_000),
        attempts: 0,
      };
      mockPrisma.authTwoFactorChallenge.findUnique.mockResolvedValue({
        ...closed,
        consumedAt: new Date(),
      });
      expect(await service.takeChallenge('token', AuthTwoFactorChallengeKind.VERIFY)).toMatchObject(
        {
          ok: false,
          reason: LoginFailureReason.TWO_FACTOR_EXPIRED,
          challenge: { id: 'c1' },
        },
      );
      mockPrisma.authTwoFactorChallenge.findUnique.mockResolvedValue({
        ...closed,
        consumedAt: null,
        expiresAt: new Date(Date.now() - 1),
      });
      expect(await service.takeChallenge('token', AuthTwoFactorChallengeKind.VERIFY)).toMatchObject(
        {
          ok: false,
          reason: LoginFailureReason.TWO_FACTOR_EXPIRED,
        },
      );
      expect(mockPrisma.authTwoFactorChallenge.updateMany).not.toHaveBeenCalled();
    });

    it('исчерпаны попытки → закрывается, TOO_MANY_ATTEMPTS', async () => {
      mockPrisma.authTwoFactorChallenge.findUnique.mockResolvedValue({
        id: 'c1',
        kind: 'VERIFY',
        consumedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        attempts: 5,
      });
      const result = await service.takeChallenge('token', AuthTwoFactorChallengeKind.VERIFY);
      expect(result).toMatchObject({
        ok: false,
        reason: LoginFailureReason.TWO_FACTOR_TOO_MANY_ATTEMPTS,
        challenge: { id: 'c1' },
      });
      expect(mockPrisma.authTwoFactorChallenge.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'c1', consumedAt: null } }),
      );
    });

    it('заявка, закрытая после пятого неверного кода, снова сообщает TOO_MANY_ATTEMPTS', async () => {
      mockPrisma.authTwoFactorChallenge.findUnique.mockResolvedValue({
        id: 'c1',
        kind: 'VERIFY',
        consumedAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
        attempts: 5,
      });
      const result = await service.takeChallenge('token', AuthTwoFactorChallengeKind.VERIFY);
      expect(result).toMatchObject({
        ok: false,
        reason: LoginFailureReason.TWO_FACTOR_TOO_MANY_ATTEMPTS,
      });
      expect(mockPrisma.authTwoFactorChallenge.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('createChallenge', () => {
    it('закрывает прежние заявки пользователя и создаёт новую; клиенту — сырой токен, в БД — хеш', async () => {
      mockPrisma.authTwoFactorChallenge.create.mockResolvedValue({});
      const token = await service.createChallenge(
        'u1',
        AuthTwoFactorChallengeKind.VERIFY,
        AuthLoginMethod.PASSWORD,
      );
      expect(token.length).toBeGreaterThanOrEqual(40);
      expect(mockPrisma.authTwoFactorChallenge.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 'u1', consumedAt: null } }),
      );
      const data = mockPrisma.authTwoFactorChallenge.create.mock.calls[0][0].data;
      expect(data.tokenHash).not.toContain(token);
      expect(data.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(data.kind).toBe(AuthTwoFactorChallengeKind.VERIFY);
      expect(data.loginMethod).toBe(AuthLoginMethod.PASSWORD);
    });
  });

  describe('resetByAdmin', () => {
    it('удаляет 2FA и отзывает все сессии пользователя', async () => {
      mockPrisma.userTwoFactor.findUnique.mockResolvedValue({ enabledAt: new Date() });
      await expect(service.resetByAdmin('u1')).resolves.toEqual({ wasEnabled: true });
      expect(mockPrisma.$transaction).toHaveBeenCalled();
      expect(mockPrisma.userRefreshToken.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'u1' },
      });
    });

    it('2FA не была настроена → wasEnabled: false, ничего не удаляется', async () => {
      mockPrisma.userTwoFactor.findUnique.mockResolvedValue(null);
      await expect(service.resetByAdmin('u1')).resolves.toEqual({ wasEnabled: false });
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('disable', () => {
    it('требует действующий код и удаляет запись 2FA', async () => {
      const { token } = arrangeEnabled();
      mockPrisma.$executeRaw.mockResolvedValue(1);
      await service.disable('u1', token);
      expect(mockPrisma.userTwoFactor.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1' } });
    });

    it('с неверным кодом 2FA не отключается', async () => {
      arrangeEnabled();
      mockPrisma.$executeRaw.mockResolvedValue(0);
      await expect(service.disable('u1', '000000')).rejects.toThrow(TwoFactorFlowError);
      expect(mockPrisma.userTwoFactor.deleteMany).not.toHaveBeenCalled();
    });
  });
});
