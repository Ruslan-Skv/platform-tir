import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, SalaryRole } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import {
  type EffectivePeriod,
  findPeriodsOverlap,
  parseIsoDateOrNull,
  periodLabel,
  sortPeriods,
  validateContinuousChain,
} from '../../../common/utils/effective-periods.helper';
import {
  DEFAULT_GLOBAL_PARAMS,
  DEFAULT_SALARY_CATEGORIES,
  SALARY_ROLE_LABELS,
  toDateIso,
  toNum,
} from '../salary.constants';
import {
  type CreateSalaryCategoryDto,
  SaveSalaryCategoryRatesDto,
  UpdateSalaryCategoryDto,
  UpsertSalaryRateRuleDto,
} from '../dto/salary-category.dto';
import {
  SaveSalaryEmployeeSalaryPeriodsDto,
  SaveSalaryGlobalParamsDto,
  SaveSalarySalesPlanPeriodsDto,
  UpdateSalaryBrigadierDto,
} from '../dto/save-salary-global-settings.dto';

/** Числовые поля общих параметров (датированы — периоды salary_global_params). */
const GLOBAL_PARAM_KEYS = [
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
] as const;

/** Поля ставок направления (датированы — периоды salary_category_rates). */
const CATEGORY_RATE_KEYS = [
  'vsPercent',
  'splitSign',
  'splitClose',
  'managerPercent',
  'surveyorPercent',
  'brigadierPercent',
  'minPrepaidPercent',
] as const;

/** Поля плана продаж менеджера. */
const PLAN_KEYS = [
  'threshold1',
  'threshold2',
  'threshold3',
  'percent1',
  'percent2',
  'percent3',
] as const;

/** Ставки нового направления по умолчанию (первый период). */
const DEFAULT_CATEGORY_RATES = {
  vsPercent: 0,
  splitSign: 0.7,
  splitClose: 0.3,
  managerPercent: 3,
  surveyorPercent: 0,
  brigadierPercent: 0,
  minPrepaidPercent: 0,
} as const;

/** Пользователь для ответов настроек: id + ФИО. */
const PERSON_SELECT = { id: true, firstName: true, lastName: true } as const;
const BRIGADIER_INCLUDE = { brigadier: { select: PERSON_SELECT } } as const;
const CATEGORY_LEAD_SPECIALIST_INCLUDE = { leadSpecialist: { select: PERSON_SELECT } } as const;

type PeriodDatesInput = { id?: string; dateFrom?: string | null; dateTo?: string | null };
type ParsedPeriodDates = { id?: string; dateFrom: Date | null; dateTo: Date | null };

/** ФИО пользователя для ответов («Фамилия Имя»), либо null. */
function userFullName(
  user: { firstName: string | null; lastName: string | null } | null | undefined,
) {
  return user != null
    ? [user.lastName, user.firstName].filter(Boolean).join(' ').trim() || null
    : null;
}

/** Период из запроса: разбор дат (остальные поля записи сохраняются) и «конец не раньше начала». */
function parsePeriod<T extends PeriodDatesInput>(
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
function assertOwnIds(periods: ParsedPeriodDates[], existingIds: Set<string>, label: string) {
  for (const period of periods) {
    if (period.id && !existingIds.has(period.id)) {
      throw new BadRequestException(`${label}: период не найден`);
    }
  }
}

function assertNoOverlap(periods: EffectivePeriod[], label: string) {
  const overlap = findPeriodsOverlap(periods);
  if (overlap) {
    throw new BadRequestException(
      `${label} пересекаются: ${periodLabel(overlap[0])} и ${periodLabel(overlap[1])}`,
    );
  }
}

/** Период для ответа: id, границы «ГГГГ-ММ-ДД» и значения. */
function serializePeriod(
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

/** Поля записи по ключам: Decimal → number, логические — как есть. */
function pickValues<K extends string>(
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

/**
 * Синхронизация периодов: отсутствующие удаляются, свои обновляются по id, без id создаются.
 */
async function syncPeriods<T extends ParsedPeriodDates>(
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

type UserPeriodRow = EffectivePeriod & {
  userId: string;
  user: { id: string; firstName: string | null; lastName: string | null };
};

/** Периоды нескольких сотрудников → по сотруднику с его периодами. */
function groupUserPeriods<R extends UserPeriodRow & { id: string }>(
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

const planValues = (row: Record<string, unknown>) =>
  pickValues(row, PLAN_KEYS) as Record<(typeof PLAN_KEYS)[number], number>;

@Injectable()
export class SalarySettingsService {
  constructor(private prisma: PrismaService) {}

  /** Полные настройки: общие параметры и ставки по периодам, направления с правилами. */
  async getSettings() {
    await this.ensureDefaults();
    const [global, paramsPeriods, categories, salaryRows, planRows] = await Promise.all([
      this.prisma.salaryGlobalSetting.findUnique({
        where: { id: 'singleton' },
        include: BRIGADIER_INCLUDE,
      }),
      this.prisma.salaryGlobalParams.findMany({
        orderBy: [{ dateFrom: { sort: 'asc', nulls: 'first' } }],
      }),
      this.prisma.salaryCategory.findMany({
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        include: {
          rateRules: { include: { office: { select: { id: true, name: true } } } },
          ratePeriods: true,
          ...CATEGORY_LEAD_SPECIALIST_INCLUDE,
        },
      }),
      this.prisma.salaryEmployeeSalary.findMany({
        where: { monthlySalary: { gt: 0 } },
        include: { user: { select: PERSON_SELECT } },
        orderBy: [{ userId: 'asc' }, { dateFrom: { sort: 'asc', nulls: 'first' } }],
      }),
      this.prisma.salaryManagerSalesPlan.findMany({
        where: {
          OR: [{ threshold1: { gt: 0 } }, { threshold2: { gt: 0 } }, { threshold3: { gt: 0 } }],
        },
        include: { user: { select: PERSON_SELECT } },
        orderBy: [{ userId: 'asc' }, { dateFrom: { sort: 'asc', nulls: 'first' } }],
      }),
    ]);
    return {
      global: {
        brigadierUserId: global?.brigadierUserId ?? null,
        brigadierName: userFullName(global?.brigadier),
        updatedAt: global?.updatedAt ?? null,
        paramsPeriods: paramsPeriods.map((p) => ({
          ...serializePeriod(
            p,
            pickValues(p as unknown as Record<string, unknown>, GLOBAL_PARAM_KEYS),
          ),
        })),
      },
      employeeSalaries: groupUserPeriods(salaryRows, (row) => ({
        monthlySalary: toNum(row.monthlySalary),
      })),
      managerSalesPlans: groupUserPeriods(
        planRows as unknown as (UserPeriodRow & { id: string })[],
        (row) => planValues(row as unknown as Record<string, unknown>),
      ),
      roles: SALARY_ROLE_LABELS,
      categories: categories.map((c) => this.serializeCategory(c)),
    };
  }

  // --- Назначение бригадира (не датировано) ---

  async saveBrigadier(dto: UpdateSalaryBrigadierDto) {
    await this.ensureGlobalRow();
    const updated = await this.prisma.salaryGlobalSetting.update({
      where: { id: 'singleton' },
      data: { brigadierUserId: await this.resolveUserId(dto.brigadierUserId) },
      include: BRIGADIER_INCLUDE,
    });
    return {
      brigadierUserId: updated.brigadierUserId,
      brigadierName: userFullName(updated.brigadier),
      updatedAt: updated.updatedAt,
    };
  }

  // --- Общие параметры: непрерывная шкала периодов ---

  async saveGlobalParams(dto: SaveSalaryGlobalParamsDto) {
    const parsed = dto.periods.map((p, i) => parsePeriod(p, `Период параметров №${i + 1}`));
    const chainError = validateContinuousChain(parsed);
    if (chainError) throw new BadRequestException(chainError);
    const existing = await this.prisma.salaryGlobalParams.findMany({ select: { id: true } });
    assertOwnIds(parsed, new Set(existing.map((e) => e.id)), 'Общие параметры');
    await this.prisma.$transaction((tx) =>
      syncPeriods(tx, parsed, {
        removeMissing: (keepIds) =>
          tx.salaryGlobalParams.deleteMany({
            where: keepIds.length > 0 ? { id: { notIn: keepIds } } : {},
          }),
        update: (tx, period) =>
          tx.salaryGlobalParams.update({
            where: { id: period.id! },
            data: {
              ...pickValues(period as unknown as Record<string, unknown>, GLOBAL_PARAM_KEYS),
              dateFrom: period.dateFrom,
              dateTo: period.dateTo,
            } as Prisma.SalaryGlobalParamsUncheckedUpdateInput,
          }),
        create: (tx, period) =>
          tx.salaryGlobalParams.create({
            data: {
              ...pickValues(period as unknown as Record<string, unknown>, GLOBAL_PARAM_KEYS),
              dateFrom: period.dateFrom,
              dateTo: period.dateTo,
            } as unknown as Prisma.SalaryGlobalParamsUncheckedCreateInput,
          }),
      }),
    );
    const rows = await this.prisma.salaryGlobalParams.findMany();
    return sortPeriods(rows).map((p) => ({
      ...serializePeriod(p, pickValues(p as unknown as Record<string, unknown>, GLOBAL_PARAM_KEYS)),
    }));
  }

  // --- Оклады сотрудников: периоды без пересечений ---

  async saveEmployeeSalaryPeriods(userId: string, dto: SaveSalaryEmployeeSalaryPeriodsDto) {
    await this.resolveUserId(userId);
    const parsed = dto.periods.map((p, i) => parsePeriod(p, `Период оклада №${i + 1}`));
    assertNoOverlap(parsed, 'Периоды оклада');
    const existing = await this.prisma.salaryEmployeeSalary.findMany({
      where: { userId },
      select: { id: true },
    });
    assertOwnIds(parsed, new Set(existing.map((e) => e.id)), 'Оклад');
    await this.prisma.$transaction((tx) =>
      syncPeriods(tx, parsed, {
        removeMissing: (keepIds) =>
          tx.salaryEmployeeSalary.deleteMany({
            where: { userId, ...(keepIds.length > 0 ? { id: { notIn: keepIds } } : {}) },
          }),
        update: (tx, period) =>
          tx.salaryEmployeeSalary.update({
            where: { id: period.id! },
            data: {
              monthlySalary: period.monthlySalary,
              dateFrom: period.dateFrom,
              dateTo: period.dateTo,
            },
          }),
        create: (tx, period) =>
          tx.salaryEmployeeSalary.create({
            data: {
              userId,
              monthlySalary: period.monthlySalary,
              dateFrom: period.dateFrom,
              dateTo: period.dateTo,
            },
          }),
      }),
    );
    return this.getUserPeriods('salary', userId);
  }

  async removeEmployeeSalaries(userId: string) {
    await this.prisma.salaryEmployeeSalary.deleteMany({ where: { userId } });
    return { ok: true };
  }

  // --- Планы продаж менеджеров: периоды без пересечений ---

  async saveSalesPlanPeriods(userId: string, dto: SaveSalarySalesPlanPeriodsDto) {
    await this.resolveUserId(userId);
    const parsed = dto.periods.map((p, i) => parsePeriod(p, `Период плана №${i + 1}`));
    assertNoOverlap(parsed, 'Периоды плана');
    const existing = await this.prisma.salaryManagerSalesPlan.findMany({
      where: { userId },
      select: { id: true },
    });
    assertOwnIds(parsed, new Set(existing.map((e) => e.id)), 'План продаж');
    const values = (period: (typeof parsed)[number]) =>
      pickValues(period as unknown as Record<string, unknown>, PLAN_KEYS) as Record<
        (typeof PLAN_KEYS)[number],
        number
      >;
    await this.prisma.$transaction((tx) =>
      syncPeriods(tx, parsed, {
        removeMissing: (keepIds) =>
          tx.salaryManagerSalesPlan.deleteMany({
            where: { userId, ...(keepIds.length > 0 ? { id: { notIn: keepIds } } : {}) },
          }),
        update: (tx, period) =>
          tx.salaryManagerSalesPlan.update({
            where: { id: period.id! },
            data: { ...values(period), dateFrom: period.dateFrom, dateTo: period.dateTo },
          }),
        create: (tx, period) =>
          tx.salaryManagerSalesPlan.create({
            data: { userId, ...values(period), dateFrom: period.dateFrom, dateTo: period.dateTo },
          }),
      }),
    );
    return this.getUserPeriods('plan', userId);
  }

  async removeSalesPlans(userId: string) {
    await this.prisma.salaryManagerSalesPlan.deleteMany({ where: { userId } });
    return { ok: true };
  }

  // --- Направления ---

  async createCategory(dto: CreateSalaryCategoryDto) {
    const existing = await this.prisma.salaryCategory.findUnique({ where: { code: dto.code } });
    if (existing) {
      throw new BadRequestException(`Направление с кодом «${dto.code}» уже существует`);
    }
    const leadSpecialistUserId = await this.resolveUserId(dto.leadSpecialistUserId);
    // Ставки направления живут периодами: при создании открывается первый бессрочный период
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.salaryCategory.create({
        data: {
          code: dto.code,
          name: dto.name,
          leadSpecialistUserId,
          isActive: dto.isActive ?? true,
          sortOrder: dto.sortOrder ?? 0,
        },
      });
      await tx.salaryCategoryRates.create({
        data: {
          categoryId: created.id,
          dateFrom: null,
          dateTo: null,
          vsPercent: dto.vsPercent ?? DEFAULT_CATEGORY_RATES.vsPercent,
          splitSign: dto.splitSign ?? DEFAULT_CATEGORY_RATES.splitSign,
          splitClose: dto.splitClose ?? DEFAULT_CATEGORY_RATES.splitClose,
          managerPercent: dto.managerPercent ?? DEFAULT_CATEGORY_RATES.managerPercent,
          surveyorPercent: dto.surveyorPercent ?? DEFAULT_CATEGORY_RATES.surveyorPercent,
          brigadierPercent: dto.brigadierPercent ?? DEFAULT_CATEGORY_RATES.brigadierPercent,
          minPrepaidPercent: dto.minPrepaidPercent ?? DEFAULT_CATEGORY_RATES.minPrepaidPercent,
        },
      });
      return created;
    });
  }

  /** Справочные поля направления; ставки меняются отдельно — saveCategoryRates. */
  async updateCategory(id: string, dto: UpdateSalaryCategoryDto) {
    await this.ensureCategory(id);
    const data: Prisma.SalaryCategoryUncheckedUpdateInput = {};
    if (dto.code !== undefined) data.code = dto.code;
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.leadSpecialistUserId !== undefined) {
      data.leadSpecialistUserId = await this.resolveUserId(dto.leadSpecialistUserId);
    }
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    if (dto.sortOrder !== undefined) data.sortOrder = dto.sortOrder;
    return this.prisma.salaryCategory.update({ where: { id }, data });
  }

  /** Ставки направления: полный список периодов (непрерывная шкала). */
  async saveCategoryRates(categoryId: string, dto: SaveSalaryCategoryRatesDto) {
    await this.ensureCategory(categoryId);
    const parsed = dto.periods.map((p, i) => parsePeriod(p, `Период ставок №${i + 1}`));
    const chainError = validateContinuousChain(parsed);
    if (chainError) throw new BadRequestException(chainError);
    const existing = await this.prisma.salaryCategoryRates.findMany({
      where: { categoryId },
      select: { id: true },
    });
    assertOwnIds(parsed, new Set(existing.map((e) => e.id)), 'Ставки направления');
    const values = (period: (typeof parsed)[number]) =>
      pickValues(period as unknown as Record<string, unknown>, CATEGORY_RATE_KEYS);
    await this.prisma.$transaction((tx) =>
      syncPeriods(tx, parsed, {
        removeMissing: (keepIds) =>
          tx.salaryCategoryRates.deleteMany({
            where: { categoryId, ...(keepIds.length > 0 ? { id: { notIn: keepIds } } : {}) },
          }),
        update: (tx, period) =>
          tx.salaryCategoryRates.update({
            where: { id: period.id! },
            data: {
              ...values(period),
              dateFrom: period.dateFrom,
              dateTo: period.dateTo,
            } as Prisma.SalaryCategoryRatesUncheckedUpdateInput,
          }),
        create: (tx, period) =>
          tx.salaryCategoryRates.create({
            data: {
              categoryId,
              ...values(period),
              dateFrom: period.dateFrom,
              dateTo: period.dateTo,
            } as unknown as Prisma.SalaryCategoryRatesUncheckedCreateInput,
          }),
      }),
    );
    const rows = await this.prisma.salaryCategoryRates.findMany({ where: { categoryId } });
    return sortPeriods(rows).map((r) => ({
      ...serializePeriod(
        r,
        pickValues(r as unknown as Record<string, unknown>, CATEGORY_RATE_KEYS),
      ),
    }));
  }

  async removeCategory(id: string) {
    await this.ensureCategory(id);
    const contractsCount = await this.prisma.salaryContract.count({ where: { categoryId: id } });
    if (contractsCount > 0) {
      throw new BadRequestException(
        `Нельзя удалить направление: к нему привязано договоров — ${contractsCount}. Снимите направление с активного использования.`,
      );
    }
    // Периоды ставок и правила удаляются каскадом
    await this.prisma.salaryCategory.delete({ where: { id } });
    return { ok: true };
  }

  // --- Правила ставок по офисам: переопределение на период ---

  async upsertRateRule(categoryId: string, dto: UpsertSalaryRateRuleDto) {
    await this.ensureCategory(categoryId);
    if (dto.officeId) {
      const office = await this.prisma.office.findUnique({ where: { id: dto.officeId } });
      if (!office) throw new NotFoundException(`Офис ${dto.officeId} не найден`);
    }
    const existing = dto.id
      ? await this.prisma.salaryRateRule.findFirst({ where: { id: dto.id, categoryId } })
      : null;
    if (dto.id && !existing) throw new NotFoundException(`Правило ${dto.id} не найдено`);

    const role = dto.role ?? existing?.role;
    if (!role) throw new BadRequestException('Укажите должность правила');
    const officeId = dto.officeId !== undefined ? dto.officeId : (existing?.officeId ?? null);
    const candidate = parsePeriod(
      {
        dateFrom:
          dto.dateFrom !== undefined ? dto.dateFrom : (toDateIso(existing?.dateFrom) ?? null),
        dateTo: dto.dateTo !== undefined ? dto.dateTo : (toDateIso(existing?.dateTo) ?? null),
      },
      'Правило ставок',
    );
    // Правила с тем же ключом (направление + офис + должность) не пересекаются по периодам
    const siblings = await this.prisma.salaryRateRule.findMany({
      where: {
        categoryId,
        officeId,
        role: role as SalaryRole,
        isActive: true,
        ...(existing ? { id: { not: existing.id } } : {}),
      },
    });
    const overlap = findPeriodsOverlap([
      ...siblings,
      { dateFrom: candidate.dateFrom, dateTo: candidate.dateTo },
    ]);
    if (overlap) {
      throw new BadRequestException(
        `Правила ставок пересекаются: ${periodLabel(overlap[0])} и ${periodLabel(overlap[1])}`,
      );
    }
    const data = {
      officeId,
      role: role as Prisma.SalaryRateRuleUncheckedCreateInput['role'],
      percent: dto.percent,
      isActive: dto.isActive ?? existing?.isActive ?? true,
      dateFrom: candidate.dateFrom,
      dateTo: candidate.dateTo,
    };
    return existing
      ? this.prisma.salaryRateRule.update({ where: { id: existing.id }, data })
      : this.prisma.salaryRateRule.create({ data: { categoryId, ...data } });
  }

  async removeRateRule(categoryId: string, ruleId: string) {
    const rule = await this.prisma.salaryRateRule.findFirst({
      where: { id: ruleId, categoryId },
    });
    if (!rule) throw new NotFoundException(`Правило ${ruleId} не найдено`);
    await this.prisma.salaryRateRule.delete({ where: { id: ruleId } });
    return { ok: true };
  }

  // --- Внутреннее ---

  /** Периоды оклада / плана одного сотрудника с его ФИО. */
  private async getUserPeriods(kind: 'salary' | 'plan', userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: PERSON_SELECT,
    });
    if (kind === 'salary') {
      const rows = await this.prisma.salaryEmployeeSalary.findMany({ where: { userId } });
      return {
        userId,
        userName: userFullName(user),
        periods: sortPeriods(rows).map((row) =>
          serializePeriod(row, { monthlySalary: toNum(row.monthlySalary) }),
        ),
      };
    }
    const rows = await this.prisma.salaryManagerSalesPlan.findMany({ where: { userId } });
    return {
      userId,
      userName: userFullName(user),
      periods: sortPeriods(rows).map((row) =>
        serializePeriod(row, planValues(row as unknown as Record<string, unknown>)),
      ),
    };
  }

  private serializeCategory(category: {
    id: string;
    code: string;
    name: string;
    leadSpecialistUserId: string | null;
    leadSpecialist?: { id: string; firstName: string | null; lastName: string | null } | null;
    isActive: boolean;
    sortOrder: number;
    ratePeriods: Array<EffectivePeriod & { id: string } & Record<string, unknown>>;
    rateRules: Array<{
      id: string;
      officeId: string | null;
      role: string;
      percent: Prisma.Decimal;
      isActive: boolean;
      dateFrom: Date | null;
      dateTo: Date | null;
      office: { id: string; name: string } | null;
    }>;
  }) {
    return {
      id: category.id,
      code: category.code,
      name: category.name,
      leadSpecialistUserId: category.leadSpecialistUserId,
      leadSpecialistName: userFullName(category.leadSpecialist),
      isActive: category.isActive,
      sortOrder: category.sortOrder,
      ratePeriods: sortPeriods(category.ratePeriods).map((r) => ({
        ...serializePeriod(r, pickValues(r, CATEGORY_RATE_KEYS)),
      })),
      rateRules: category.rateRules.map((r) => ({
        id: r.id,
        officeId: r.officeId,
        officeName: r.office?.name ?? null,
        role: r.role,
        percent: toNum(r.percent),
        isActive: r.isActive,
        dateFrom: toDateIso(r.dateFrom),
        dateTo: toDateIso(r.dateTo),
      })),
    };
  }

  /** Первичный посев: строка бригадира, первый период общих параметров и направления
   *  по умолчанию (идемпотентно). */
  private async ensureDefaults() {
    await this.ensureGlobalRow();
    if ((await this.prisma.salaryGlobalParams.count()) === 0) {
      await this.prisma.salaryGlobalParams.create({ data: { ...DEFAULT_GLOBAL_PARAMS } });
    }
    if ((await this.prisma.salaryCategory.count()) === 0) {
      await this.prisma.$transaction(async (tx) => {
        for (const c of DEFAULT_SALARY_CATEGORIES) {
          const created = await tx.salaryCategory.create({
            data: { code: c.code, name: c.name, sortOrder: c.sortOrder },
          });
          await tx.salaryCategoryRates.create({
            data: {
              categoryId: created.id,
              vsPercent: c.vsPercent,
              splitSign: c.splitSign,
              splitClose: c.splitClose,
              managerPercent: c.managerPercent,
              surveyorPercent: c.surveyorPercent,
              brigadierPercent: c.brigadierPercent,
              minPrepaidPercent: DEFAULT_CATEGORY_RATES.minPrepaidPercent,
            },
          });
        }
      });
    }
  }

  /** Идентификатор пользователя из DTO: '' → null, с проверкой существования. */
  private async resolveUserId(userId: string | null | undefined): Promise<string | null> {
    const trimmed = userId?.trim() || null;
    if (trimmed) {
      const user = await this.prisma.user.findUnique({ where: { id: trimmed } });
      if (!user) throw new NotFoundException(`Пользователь ${trimmed} не найден`);
    }
    return trimmed;
  }

  private ensureGlobalRow() {
    return this.prisma.salaryGlobalSetting.upsert({
      where: { id: 'singleton' },
      create: { id: 'singleton' },
      update: {},
    });
  }

  private async ensureCategory(id: string) {
    const category = await this.prisma.salaryCategory.findUnique({ where: { id } });
    if (!category) throw new NotFoundException(`Направление ${id} не найдено`);
    return category;
  }
}
