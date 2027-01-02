import { Injectable, Logger } from '@nestjs/common';
import { AuthLoginEvent, AuthLoginMethod, Prisma } from '@prisma/client';
import type { Request } from 'express';
import { PrismaService } from '../../database/prisma.service';

/** События входа старше этого срока удаляются ежесуточной уборкой. */
export const LOGIN_EVENT_RETENTION_DAYS = 180;
export const LOGIN_EVENTS_MAX_PAGE_SIZE = 200;
const EMAIL_MAX_LENGTH = 254;
const USER_AGENT_MAX_LENGTH = 512;
const REASON_MAX_LENGTH = 64;
const IP_MAX_LENGTH = 64;

/** Причины неудачных попыток — короткие коды, подписи к ним даёт интерфейс. */
export const LoginFailureReason = {
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  ACCOUNT_DISABLED: 'ACCOUNT_DISABLED',
  OAUTH_ERROR: 'OAUTH_ERROR',
  TWO_FACTOR_INVALID_CODE: 'TWO_FACTOR_INVALID_CODE',
  TWO_FACTOR_EXPIRED: 'TWO_FACTOR_EXPIRED',
  TWO_FACTOR_TOO_MANY_ATTEMPTS: 'TWO_FACTOR_TOO_MANY_ATTEMPTS',
  TWO_FACTOR_NOT_CONFIGURED: 'TWO_FACTOR_NOT_CONFIGURED',
} as const;
export type LoginFailureReason = (typeof LoginFailureReason)[keyof typeof LoginFailureReason];

export type LoginAuditContext = {
  method: AuthLoginMethod;
  success: boolean;
  userId?: string | null;
  email?: string | null;
  failureReason?: string | null;
  /** Попытка завершена после шага 2FA */
  twoFactor?: boolean;
};

export type LoginAuditRequestMeta = { ip: string | null; userAgent: string | null };

export type LoginEventsListParams = {
  page: number;
  pageSize: number;
  search?: string | null;
  success?: boolean | null;
  method?: AuthLoginMethod | null;
  userId?: string | null;
  from?: Date | null;
  to?: Date | null;
};

function truncate(value: string | null | undefined, max: number): string | null {
  if (!value) return null;
  return value.length > max ? value.slice(0, max) : value;
}

/** IP и User-Agent попытки входа. trust proxy включён, поэтому req.ip — адрес клиента за nginx. */
export function extractLoginAuditMeta(req: Pick<Request, 'ip' | 'headers'>): LoginAuditRequestMeta {
  const userAgent = req.headers?.['user-agent'];
  return {
    ip: truncate(req.ip, IP_MAX_LENGTH),
    userAgent: truncate(typeof userAgent === 'string' ? userAgent : null, USER_AGENT_MAX_LENGTH),
  };
}

@Injectable()
export class LoginAuditService {
  private readonly logger = new Logger(LoginAuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Журнал не должен мешать входу: ошибка записи только логируется. */
  async record(
    req: Pick<Request, 'ip' | 'headers'> | LoginAuditRequestMeta | undefined,
    ctx: LoginAuditContext,
  ): Promise<void> {
    const meta =
      req && 'headers' in req
        ? extractLoginAuditMeta(req)
        : {
            ip: truncate(req?.ip ?? null, IP_MAX_LENGTH),
            userAgent: truncate(req?.userAgent ?? null, USER_AGENT_MAX_LENGTH),
          };
    try {
      await this.prisma.authLoginEvent.create({
        data: {
          userId: ctx.userId ?? null,
          email: truncate(ctx.email?.trim() || null, EMAIL_MAX_LENGTH),
          method: ctx.method,
          success: ctx.success,
          failureReason: ctx.success
            ? null
            : truncate(ctx.failureReason ?? null, REASON_MAX_LENGTH),
          twoFactor: ctx.twoFactor ?? false,
          ip: meta.ip,
          userAgent: meta.userAgent,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Не удалось записать событие входа в журнал: ${message}`);
    }
  }

  async list(params: LoginEventsListParams): Promise<{
    items: AuthLoginEvent[];
    total: number;
    page: number;
    pageSize: number;
  }> {
    const pageSize = Math.min(Math.max(params.pageSize, 1), LOGIN_EVENTS_MAX_PAGE_SIZE);
    const page = Math.max(params.page, 1);
    const where: Prisma.AuthLoginEventWhereInput = {};
    const search = params.search?.trim();
    if (search) {
      where.OR = [{ email: { contains: search, mode: 'insensitive' } }, { userId: search }];
    }
    if (params.success !== null && params.success !== undefined) where.success = params.success;
    if (params.method) where.method = params.method;
    if (params.userId) where.userId = params.userId;
    if (params.from || params.to) {
      where.createdAt = {
        ...(params.from ? { gte: params.from } : {}),
        ...(params.to ? { lte: params.to } : {}),
      };
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.authLoginEvent.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.authLoginEvent.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  /** Удаляет события старше срока хранения; возвращает число удалённых записей. */
  async sweep(now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - LOGIN_EVENT_RETENTION_DAYS * 24 * 60 * 60_000);
    const result = await this.prisma.authLoginEvent.deleteMany({
      where: { createdAt: { lt: cutoff } },
    });
    return result.count;
  }
}
