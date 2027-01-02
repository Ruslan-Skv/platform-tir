import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { AuthLoginMethod } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { UsersService } from '../users/users.service';
import { PasswordResetMailService } from './password-reset-mail.service';
import { LoginAuditService } from './login-audit/login-audit.service';
import { TwoFactorService } from './two-factor/two-factor.service';
import { AccountDisabledException, AuthService } from './auth.service';

jest.mock('bcrypt');

describe('AuthService', () => {
  let service: AuthService;
  let usersService: UsersService;

  const mockUsersService = {
    findByEmail: jest.fn(),
    create: jest.fn(),
    completeGuestRegistration: jest.fn(),
  };

  const mockJwtService = {
    sign: jest.fn(() => 'jwt-token'),
  };

  const mockPrisma = {
    passwordResetToken: { create: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
    user: { update: jest.fn(), findUnique: jest.fn() },
    userRefreshToken: {
      create: jest.fn().mockResolvedValue({}),
      delete: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      findUnique: jest.fn(),
    },
    $transaction: jest.fn((fns) => Promise.all(fns.map((fn: () => unknown) => fn()))),
  };

  const mockConfigService = {
    get: jest.fn((key: string, def?: string) =>
      key === 'SITE_URL' ? 'http://localhost:3000' : def,
    ),
  };

  const mockPasswordResetMail = {
    sendPasswordResetEmail: jest.fn().mockResolvedValue(true),
  };

  const mockTwoFactor = {
    resolveLoginRequirement: jest.fn().mockResolvedValue(null),
    createChallenge: jest.fn().mockResolvedValue('challenge-token'),
    consumeChallenge: jest.fn().mockResolvedValue({ count: 1 }),
  };

  const mockLoginAudit = {
    record: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: mockUsersService },
        { provide: JwtService, useValue: mockJwtService },
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ConfigService, useValue: mockConfigService },
        { provide: PasswordResetMailService, useValue: mockPasswordResetMail },
        { provide: TwoFactorService, useValue: mockTwoFactor },
        { provide: LoginAuditService, useValue: mockLoginAudit },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    usersService = module.get<UsersService>(UsersService);
  });

  describe('validateUser', () => {
    it('возвращает null, если пользователь не найден', async () => {
      mockUsersService.findByEmail.mockResolvedValue(null);
      const result = await service.validateUser('unknown@test.com', 'pass');
      expect(result).toBeNull();
    });

    it('возвращает null, если пароль неверный', async () => {
      mockUsersService.findByEmail.mockResolvedValue({
        id: 'u1',
        email: 'user@test.com',
        password: 'hashed',
        role: 'USER',
        isActive: true,
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);
      const result = await service.validateUser('user@test.com', 'wrong');
      expect(result).toBeNull();
      expect(bcrypt.compare).toHaveBeenCalledWith('wrong', 'hashed');
    });

    it('возвращает пользователя без пароля при верном пароле', async () => {
      const user = {
        id: 'u1',
        email: 'user@test.com',
        password: 'hashed',
        firstName: 'John',
        lastName: 'Doe',
        role: 'USER',
        isActive: true,
      };
      mockUsersService.findByEmail.mockResolvedValue(user);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      const result = await service.validateUser('user@test.com', 'correct');
      expect(result).not.toBeNull();
      expect(result).not.toHaveProperty('password');
      expect(result?.email).toBe('user@test.com');
    });

    it('отключённая учётная запись: неверный пароль не раскрывает состояние, верный — AccountDisabledException', async () => {
      mockUsersService.findByEmail.mockResolvedValue({
        id: 'u1',
        email: 'user@test.com',
        password: 'hashed',
        role: 'MANAGER',
        isActive: false,
      });

      (bcrypt.compare as jest.Mock).mockResolvedValue(false);
      await expect(service.validateUser('user@test.com', 'wrong')).resolves.toBeNull();

      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      await expect(service.validateUser('user@test.com', 'correct')).rejects.toThrow(
        AccountDisabledException,
      );
    });
  });

  describe('login', () => {
    const activeUser = {
      id: 'u1',
      email: 'user@test.com',
      role: 'USER',
      firstName: 'John',
      lastName: 'Doe',
    };

    it('возвращает access_token и данные пользователя', async () => {
      const result = await service.login(activeUser);
      expect('twoFactorRequired' in result).toBe(false);
      if ('twoFactorRequired' in result) throw new Error('ожидались токены');
      expect(result.access_token).toBe('jwt-token');
      expect(typeof result.refresh_token).toBe('string');
      expect(result.refresh_token.length).toBeGreaterThan(32);
      expect(result.user).toEqual(
        expect.objectContaining({
          id: 'u1',
          email: 'user@test.com',
          role: 'USER',
          firstName: 'John',
          lastName: 'Doe',
        }),
      );
      expect(mockJwtService.sign).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'user@test.com', sub: 'u1' }),
        expect.objectContaining({ expiresIn: expect.any(String) }),
      );
      expect(mockPrisma.userRefreshToken.create).toHaveBeenCalled();
    });

    it('записывает успешный вход в журнал', async () => {
      await service.login(activeUser, { method: AuthLoginMethod.PASSWORD });
      expect(mockLoginAudit.record).toHaveBeenCalledWith(
        undefined,
        expect.objectContaining({
          method: AuthLoginMethod.PASSWORD,
          success: true,
          userId: 'u1',
          email: 'user@test.com',
        }),
      );
    });

    it('не выдаёт сессию, а возвращает заявку 2FA, когда 2FA настроена или обязательна', async () => {
      mockTwoFactor.resolveLoginRequirement.mockResolvedValueOnce('VERIFY');
      const result = await service.login(activeUser);
      expect(result).toEqual({
        twoFactorRequired: true,
        challengeToken: 'challenge-token',
        enrollment: false,
      });
      expect(mockTwoFactor.createChallenge).toHaveBeenCalledWith(
        'u1',
        'VERIFY',
        AuthLoginMethod.PASSWORD,
      );
      expect(mockJwtService.sign).not.toHaveBeenCalled();
      expect(mockPrisma.userRefreshToken.create).not.toHaveBeenCalled();
      expect(mockLoginAudit.record).not.toHaveBeenCalled();
    });

    it('обязательная для роли настройка 2FA — заявка ENROLL', async () => {
      mockTwoFactor.resolveLoginRequirement.mockResolvedValueOnce('ENROLL');
      const result = await service.login({ ...activeUser, role: 'ADMIN' });
      expect(result).toEqual({
        twoFactorRequired: true,
        challengeToken: 'challenge-token',
        enrollment: true,
      });
    });
  });

  describe('completeTwoFactorLogin', () => {
    const challenge = {
      id: 'c1',
      userId: 'u1',
      loginMethod: AuthLoginMethod.YANDEX,
    };

    it('выдаёт сессию, закрывает заявку и пишет в журнал вход с отметкой 2FA', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'u1',
        email: 'user@test.com',
        role: 'USER',
        firstName: 'John',
        lastName: 'Doe',
        isActive: true,
        isGuest: false,
      });

      const result = await service.completeTwoFactorLogin(challenge as never);

      expect(result.access_token).toBe('jwt-token');
      expect(mockTwoFactor.consumeChallenge).toHaveBeenCalledWith('c1');
      expect(mockLoginAudit.record).toHaveBeenCalledWith(
        undefined,
        expect.objectContaining({
          method: AuthLoginMethod.YANDEX,
          success: true,
          userId: 'u1',
          twoFactor: true,
        }),
      );
    });

    it('отключённый или удалённый пользователь не получает сессию', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: 'u1', isActive: false, isGuest: false });
      await expect(service.completeTwoFactorLogin(challenge as never)).rejects.toThrow(
        UnauthorizedException,
      );
      expect(mockTwoFactor.consumeChallenge).toHaveBeenCalledWith('c1');
      expect(mockJwtService.sign).not.toHaveBeenCalled();
    });
  });

  describe('register', () => {
    it('выбрасывает ConflictException, если email уже занят (не гость)', async () => {
      mockUsersService.completeGuestRegistration.mockResolvedValue(null);
      mockUsersService.findByEmail.mockResolvedValue({
        id: 'u1',
        email: 'user@test.com',
        isGuest: false,
      });
      await expect(service.register('user@test.com', 'password123', 'John', 'Doe')).rejects.toThrow(
        ConflictException,
      );
      await expect(service.register('user@test.com', 'password123', 'John', 'Doe')).rejects.toThrow(
        'Пользователь с таким email уже зарегистрирован',
      );
    });

    it('создаёт пользователя и возвращает login при новом email', async () => {
      mockUsersService.completeGuestRegistration.mockResolvedValue(null);
      mockUsersService.findByEmail.mockResolvedValue(null);
      const created = {
        id: 'u-new',
        email: 'new@test.com',
        firstName: 'New',
        lastName: 'User',
        role: 'USER',
      };
      mockUsersService.create.mockResolvedValue(created);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed');

      const result = await service.register('new@test.com', 'password123', 'New', 'User');

      if ('twoFactorRequired' in result) throw new Error('ожидались токены');
      expect(result.access_token).toBe('jwt-token');
      expect(result.user.email).toBe('new@test.com');
      expect(usersService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'new@test.com',
          password: 'password123',
          firstName: 'New',
          lastName: 'User',
        }),
      );
      expect(mockLoginAudit.record).toHaveBeenCalledWith(
        undefined,
        expect.objectContaining({ method: AuthLoginMethod.REGISTER, success: true }),
      );
    });
  });
});
