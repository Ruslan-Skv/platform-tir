import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  type EffectivePeriod,
  findPeriodsOverlap,
  parseIsoDateOrNull,
  periodLabel,
  sortPeriods,
} from '../../../common/utils/effective-periods.helper';
import { toDateIso, toNum } from '../salary.constants';
import { PrismaService } from '../../../database/prisma.service';

/**
 * Общее для сервисов настроек расчёта з/п: ключи датированных полей, разбор и
 * сверка периодов, синхронизация строк периодов и сериализация для ответов.
 */

/** Числовые поля общих параметров (датированы — периоды salary_global_params). */
export const GLOBAL_PARAM_KEYS = [
  'taxPercent',
  'workModeEnforced',
  'workModePenaltyRub',
  'autoCloseEnforced',
  'autoClosePenaltyRub',
  'cashQrBonusEnforced',
  'cashQrBonusPercent',
  'truancyEnforced',
  'salesBonusFirstPlace',
  'salesBonusSecondPlace',
  'salesBonusThirdPlace',
  'salesBonusMinSales',
  'materialsManagerPercent',
  'materialsVsPercent',
  'materialsTaxEnforced',
] as const;

/** Поля ставок направления (датированы — периоды salary_category_rates). */
export const CATEGORY_RATE_KEYS = [
  'vsPercent',
  'splitSign',
  'splitClose',
  'managerPercent',
  'surveyorPercent',
  'brigadierPercent',
  'minPrepaidPercent',
] as const;

/** Поля плана продаж менеджера. */
export const PLAN_KEYS = [
  'threshold1',
  'threshold2',
  'threshold3',
  'percent1',
  'percent2',
  'percent3',
] as const;

/** Пользователь для ответов настроек: id + ФИО. */
export const PERSON_SELECT = { id: true, firstName: true, lastName: true } as const;
export const BRIGADIER_INCLUDE = { brigadier: { select: PERSON_SELECT } } as const;
export const MATERIALS_LEAD_INCLUDE = {
  materialsLeadSpecialist: { select: PERSON_SELECT },
} as const;
export const CATEGORY_LEAD_SPECIALIST_INCLUDE = {
  leadSpecialist: { select: PERSON_SELECT },
} as const;

export type PeriodDatesInput = { id?: string; dateFrom?: string | null; dateTo?: string | null };
export type ParsedPeriodDates = { id?: string; dateFrom: Date | null; dateTo: Date | null };

export type UserPeriodRow = EffectivePeriod & {
  userId: string;
  user: { id: string; firstName: string | null; lastName: string | null };
};

/** ФИО пользователя для ответов («Фамилия Имя»), либо null. */
export function userFullName(
  user: { firstName: string | null; lastName: string | null } | null | undefined,
) {
  return user != null
    ? [user.lastName, user.firstName].filter(Boolean).join(' ').trim() || null
    : null;
}

/** Период из запроса: разбор дат (остальные поля записи сохраняются) и «конец не раньше начала». */
export function parsePeriod<T extends PeriodDatesInput>(
  input: T,
  label: string,
): Omit<T, 'dateFrom' | 'dateTo'> & ParsedPeriodDates {
  try {
    const dateFrom = parseIsoDateOrNull(input.dateFrom);
    const dateTo = parseIsoDateOrNull(input.dateTo);
    if (dateFrom && dateTo && dateTo < dateFrom) {
      throw new Error(`дата окончания (${input.dateTo}) раньше даты начала (${input.dateFrom})`);
    }
    const rest = Object.fromEntries(
      Object.entries(input).filter(([key]) => key !== 'dateFrom' && key !== 'dateTo'),
    ) as Omit<T, 'dateFrom' | 'dateTo'>;
    return { ...rest, dateFrom, dateTo };
  } catch (e) {
    throw new BadRequestException(
      `${label}: ${e instanceof Error ? e.message : 'некорректная дата'}`,
    );
  }
}

/** «Чужой» id периода (принадлежит другой записи) — ошибка. */
export function assertOwnIds(
  periods: ParsedPeriodDates[],
  existingIds: Set<string>,
  label: string,
) {
  for (const period of periods) {
    if (period.id && !existingIds.has(period.id)) {
      throw new BadRequestException(`${label}: период не найден`);
    }
  }
}

export function assertNoOverlap(periods: EffectivePeriod[], label: string) {
  const overlap = findPeriodsOverlap(periods);
  if (overlap) {
    throw new BadRequestException(
      `${label} пересекаются: ${periodLabel(overlap[0])} и ${periodLabel(overlap[1])}`,
    );
  }
}

/** Период для ответа: id, границы «ГГГГ-ММ-ДД» и значения. */
export function serializePeriod(
  row: EffectivePeriod & { id: string },
  values: Record<string, number | boolean>,
) {
  return {
    id: row.id,
    dateFrom: toDateIso(row.dateFrom),
    dateTo: toDateIso(row.dateTo),
    ...values,
  };
}

/** Поля значения периода из запроса (без id и границ, с типами DTO) — для записи в БД. */
export function periodValueFields<T extends ParsedPeriodDates>(
  period: T,
): Omit<T, 'id' | 'dateFrom' | 'dateTo'> {
  return Object.fromEntries(
    Object.entries(period).filter(
      ([key]) => key !== 'id' && key !== 'dateFrom' && key !== 'dateTo',
    ),
  ) as Omit<T, 'id' | 'dateFrom' | 'dateTo'>;
}

/** Поля записи по ключам: Decimal → number, логические — как есть. */
export function pickValues<K extends string>(
  row: Record<string, unknown>,
  keys: readonly K[],
): Record<K, number | boolean> {
  const out = {} as Record<K, number | boolean>;
  for (const key of keys) {
    const value = row[key];
    out[key] = typeof value === 'boolean' ? value : toNum(value as Prisma.Decimal | number | null);
  }
  return out;
}

export const planValues = (row: Record<string, unknown>) =>
  pickValues(row, PLAN_KEYS) as Record<(typeof PLAN_KEYS)[number], number>;

/**
 * Синхронизация периодов: отсутствующие удаляются, свои обновляются по id, без id создаются.
 */
export async function syncPeriods<T extends ParsedPeriodDates>(
  tx: Prisma.TransactionClient,
  rows: T[],
  hooks: {
    removeMissing: (keepIds: string[]) => Promise<unknown>;
    update: (tx: Prisma.TransactionClient, period: T) => Promise<unknown>;
    create: (tx: Prisma.TransactionClient, period: T) => Promise<unknown>;
  },
) {
  const keepIds = rows.map((r) => r.id).filter((id): id is string => Boolean(id));
  await hooks.removeMissing(keepIds);
  for (const period of rows) {
    if (period.id) await hooks.update(tx, period);
    else await hooks.create(tx, period);
  }
}

/** Периоды нескольких сотрудников → по сотруднику с его периодами. */
export function groupUserPeriods<R extends UserPeriodRow & { id: string }>(
  rows: R[],
  valueOf: (row: R) => Record<string, number>,
) {
  const byUser = new Map<string, { userId: string; userName: string | null; rows: R[] }>();
  for (const row of rows) {
    const group = byUser.get(row.userId) ?? {
      userId: row.userId,
      userName: userFullName(row.user),
      rows: [],
    };
    group.rows.push(row);
    byUser.set(row.userId, group);
  }
  return [...byUser.values()].map((group) => ({
    userId: group.userId,
    userName: group.userName,
    periods: sortPeriods(group.rows).map((row) => serializePeriod(row, valueOf(row))),
  }));
}

/** Идентификатор пользователя из DTO: '' → null, с проверкой существования. */
export async function resolveUserId(
  prisma: PrismaService,
  userId: string | null | undefined,
): Promise<string | null> {
  const trimmed = userId?.trim() || null;
  if (trimmed) {
    const user = await prisma.user.findUnique({ where: { id: trimmed } });
    if (!user) throw new NotFoundException(`Пользователь ${trimmed} не найден`);
  }
  return trimmed;
}

export async function ensureCategory(prisma: PrismaService, id: string) {
  const category = await prisma.salaryCategory.findUnique({ where: { id } });
  if (!category) throw new NotFoundException(`Направление ${id} не найдено`);
  return category;
}
