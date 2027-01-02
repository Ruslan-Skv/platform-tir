import { AuthLoginMethod } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  extractLoginAuditMeta,
  LOGIN_EVENT_RETENTION_DAYS,
  LoginAuditService,
} from './login-audit.service';

describe('LoginAuditService', () => {
  let service: LoginAuditService;

  const mockPrisma = {
    authLoginEvent: {
      create: jest.fn().mockResolvedValue({}),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      deleteMany: jest.fn().mockResolvedValue({ count: 3 }),
    },
    $transaction: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new LoginAuditService(mockPrisma as unknown as PrismaService);
  });

  describe('record', () => {
    it('пишет событие с IP, User-Agent и причиной неудачи', async () => {
      await service.record(
        { ip: '203.0.113.5', headers: { 'user-agent': 'Mozilla/5.0' } },
        {
          method: AuthLoginMethod.PASSWORD,
          success: false,
          email: ' someone@example.com ',
          failureReason: 'INVALID_CREDENTIALS',
        },
      );
      expect(mockPrisma.authLoginEvent.create).toHaveBeenCalledWith({
        data: {
          userId: null,
          email: 'someone@example.com',
          method: AuthLoginMethod.PASSWORD,
          success: false,
          failureReason: 'INVALID_CREDENTIALS',
          twoFactor: false,
          ip: '203.0.113.5',
          userAgent: 'Mozilla/5.0',
        },
      });
    });

    it('успешный вход: причина не сохраняется', async () => {
      await service.record(undefined, {
        method: AuthLoginMethod.YANDEX,
        success: true,
        userId: 'u1',
        failureReason: 'IGNORED',
        twoFactor: true,
      });
      const { data } = mockPrisma.authLoginEvent.create.mock.calls[0][0];
      expect(data.failureReason).toBeNull();
      expect(data.twoFactor).toBe(true);
      expect(data.ip).toBeNull();
    });

    it('обрезает слишком длинные значения', async () => {
      await service.record(
        { ip: 'x'.repeat(100), userAgent: 'a'.repeat(1000) },
        { method: AuthLoginMethod.PASSWORD, success: true },
      );
      const { data } = mockPrisma.authLoginEvent.create.mock.calls[0][0];
      expect(data.ip).toHaveLength(64);
      expect(data.userAgent).toHaveLength(512);
    });

    it('ошибка базы не ломает вход', async () => {
      mockPrisma.authLoginEvent.create.mockRejectedValueOnce(new Error('db down'));
      await expect(
        service.record(undefined, { method: AuthLoginMethod.PASSWORD, success: true }),
      ).resolves.toBeUndefined();
    });
  });

  describe('extractLoginAuditMeta', () => {
    it('берёт ip запроса и строку user-agent', () => {
      expect(extractLoginAuditMeta({ ip: '10.0.0.1', headers: { 'user-agent': 'UA' } })).toEqual({
        ip: '10.0.0.1',
        userAgent: 'UA',
      });
      expect(extractLoginAuditMeta({ ip: undefined, headers: {} })).toEqual({
        ip: null,
        userAgent: null,
      });
    });
  });

  describe('list', () => {
    beforeEach(() => {
      mockPrisma.$transaction.mockImplementation((ops) => Promise.all(ops));
    });

    it('собирает фильтры и ограничивает страницу 200 записями', async () => {
      mockPrisma.authLoginEvent.findMany.mockResolvedValue([{ id: 'e1' }]);
      mockPrisma.authLoginEvent.count.mockResolvedValue(437);
      const result = await service.list({
        page: 2,
        pageSize: 500,
        search: 'ivan',
        success: false,
        method: AuthLoginMethod.PASSWORD,
        from: new Date('2026-01-01'),
        to: new Date('2026-02-01'),
      });
      expect(result).toEqual({ items: [{ id: 'e1' }], total: 437, page: 2, pageSize: 200 });
      const query = mockPrisma.authLoginEvent.findMany.mock.calls[0][0];
      expect(query.skip).toBe(200);
      expect(query.take).toBe(200);
      const where = {
        OR: [{ email: { contains: 'ivan', mode: 'insensitive' } }, { userId: 'ivan' }],
        success: false,
        method: AuthLoginMethod.PASSWORD,
        createdAt: { gte: new Date('2026-01-01'), lte: new Date('2026-02-01') },
      };
      expect(query.where).toEqual(where);
      expect(mockPrisma.authLoginEvent.count).toHaveBeenCalledWith({ where });
    });

    it('без фильтров возвращает всё, отсортированное по времени', async () => {
      const result = await service.list({ page: 0, pageSize: 10 });
      expect(result.page).toBe(1);
      expect(mockPrisma.authLoginEvent.findMany.mock.calls[0][0]).toMatchObject({
        where: {},
        orderBy: { createdAt: 'desc' },
        skip: 0,
        take: 10,
      });
    });
  });

  describe('sweep', () => {
    it('удаляет события старше срока хранения', async () => {
      const now = new Date('2026-07-01T00:00:00Z');
      await expect(service.sweep(now)).resolves.toBe(3);
      const { where } = mockPrisma.authLoginEvent.deleteMany.mock.calls[0][0];
      const expectedCutoff = new Date(now.getTime() - LOGIN_EVENT_RETENTION_DAYS * 86_400_000);
      expect(where.createdAt.lt.getTime()).toBe(expectedCutoff.getTime());
    });
  });
});
