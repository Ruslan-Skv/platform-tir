import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, SalaryAssignmentKind, SalaryRole } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import {
  type EffectivePeriod,
  findPeriodsOverlap,
  periodLabel,
  sortPeriods,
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
  UpdateSalaryCategoryDto,
  UpsertSalaryRateRuleDto,
} from '../dto/salary-category.dto';
import {
  ASSIGNMENT_USER_INCLUDE,
  type AssignmentRow,
  CATEGORY_RATE_KEYS,
  GLOBAL_PARAM_KEYS,
  PERSON_SELECT,
  assignmentKey,
  assignmentOn,
  ensureCategory,
  groupUserPeriods,
  parsePeriod,
  pickValues,
  planValues,
  serializeAssignmentPeriods,
  serializePeriod,
  type UserPeriodRow,
} from './salary-settings-periods.helper';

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

/**
 * Настройки расчёта з/п — чтение и справочники: агрегат настроек, назначение
 * бригадира, направления и правила ставок по офисам. Запись датированных периодов —
 * SalaryPeriodSettingsService.
 */
@Injectable()
export class SalarySettingsService {
  constructor(private prisma: PrismaService) {}

  /** Полные настройки: общие параметры и ставки по периодам, назначения по периодам,
   * направления с правилами. */
  async getSettings() {
    await this.ensureDefaults();
    const today = new Date();
    const [global, paramsPeriods, categories, salaryRows, transportRows, planRows, assignmentRows] =
      await Promise.all([
        this.prisma.salaryGlobalSetting.findUnique({ where: { id: 'singleton' } }),
        this.prisma.salaryGlobalParams.findMany({
          orderBy: [{ dateFrom: { sort: 'asc', nulls: 'first' } }],
        }),
        this.prisma.salaryCategory.findMany({
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          include: {
            rateRules: { include: { office: { select: { id: true, name: true } } } },
            ratePeriods: true,
          },
        }),
        this.prisma.salaryEmployeeSalary.findMany({
          where: { monthlySalary: { gt: 0 } },
          include: { user: { select: PERSON_SELECT } },
          orderBy: [{ userId: 'asc' }, { dateFrom: { sort: 'asc', nulls: 'first' } }],
        }),
        this.prisma.salaryEmployeeTransport.findMany({
          where: { monthlyAmount: { gt: 0 } },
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
        this.prisma.salaryPersonAssignment.findMany({ include: ASSIGNMENT_USER_INCLUDE }),
      ]);
    // Назначения по связкам: вид + направление (у бригадира и ведущего по «Материалам» направления нет)
    const assignments = new Map<string, AssignmentRow[]>();
    for (const row of assignmentRows) {
      const key = assignmentKey(row.kind, row.categoryId);
      assignments.set(key, [...(assignments.get(key) ?? []), row]);
    }
    const assignmentPeriods = (kind: SalaryAssignmentKind, categoryId: string | null) =>
      serializeAssignmentPeriods(assignments.get(assignmentKey(kind, categoryId)) ?? []);
    const brigadierPeriods = assignmentPeriods(SalaryAssignmentKind.BRIGADIER, null);
    const materialsLeadPeriods = assignmentPeriods(SalaryAssignmentKind.MATERIALS_LEAD, null);
    const brigadier = assignmentOn(
      assignments.get(assignmentKey(SalaryAssignmentKind.BRIGADIER, null)) ?? [],
      today,
    );
    const materialsLead = assignmentOn(
      assignments.get(assignmentKey(SalaryAssignmentKind.MATERIALS_LEAD, null)) ?? [],
      today,
    );
    return {
      global: {
        brigadierUserId: brigadier.userId,
        brigadierName: brigadier.userName,
        materialsLeadSpecialistUserId: materialsLead.userId,
        materialsLeadSpecialistName: materialsLead.userName,
        /** Назначения по периодам (хронологически): история смен бригадира и ведущего по «Материалам». */
        brigadierPeriods,
        materialsLeadPeriods,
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
        dayBasis: row.dayBasis,
      })),
      employeeTransports: groupUserPeriods(transportRows, (row) => ({
        monthlyAmount: toNum(row.monthlyAmount),
      })),
      managerSalesPlans: groupUserPeriods(
        planRows as unknown as (UserPeriodRow & { id: string })[],
        (row) => planValues(row as unknown as Record<string, unknown>),
      ),
      roles: SALARY_ROLE_LABELS,
      categories: categories.map((c) =>
        this.serializeCategory(
          c,
          assignmentPeriods(SalaryAssignmentKind.LEAD, c.id),
          assignmentOn(
            assignments.get(assignmentKey(SalaryAssignmentKind.LEAD, c.id)) ?? [],
            today,
          ),
        ),
      ),
    };
  }

  // --- Направления ---

  async createCategory(dto: CreateSalaryCategoryDto) {
    const existing = await this.prisma.salaryCategory.findUnique({ where: { code: dto.code } });
    if (existing) {
      throw new BadRequestException(`Направление с кодом «${dto.code}» уже существует`);
    }
    // Ставки направления живут периодами: при создании открывается первый бессрочный период.
    // Ведущий специалист не задаётся здесь: назначение датировано — SalaryPeriodSettingsService.
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.salaryCategory.create({
        data: {
          code: dto.code,
          name: dto.name,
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

  /** Справочные поля направления; ставки и ведущий специалист меняются отдельно —
   * SalaryPeriodSettingsService.saveCategoryRates / saveAssignmentPeriods. */
  async updateCategory(id: string, dto: UpdateSalaryCategoryDto) {
    await ensureCategory(this.prisma, id);
    const data: Prisma.SalaryCategoryUncheckedUpdateInput = {};
    if (dto.code !== undefined) data.code = dto.code;
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    if (dto.sortOrder !== undefined) data.sortOrder = dto.sortOrder;
    return this.prisma.salaryCategory.update({ where: { id }, data });
  }

  async removeCategory(id: string) {
    await ensureCategory(this.prisma, id);
    const contractsCount = await this.prisma.salaryContract.count({ where: { categoryId: id } });
    if (contractsCount > 0) {
      throw new BadRequestException(
        `Нельзя удалить направление: к нему привязано договоров — ${contractsCount}. Снимите направление с активного использования.`,
      );
    }
    // Периоды ставок, правил и назначений удаляются каскадом
    await this.prisma.salaryCategory.delete({ where: { id } });
    return { ok: true };
  }

  // --- Правила ставок по офисам: переопределение на период ---

  async upsertRateRule(categoryId: string, dto: UpsertSalaryRateRuleDto) {
    await ensureCategory(this.prisma, categoryId);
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

  private serializeCategory(
    category: {
      id: string;
      code: string;
      name: string;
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
    },
    /** Периоды назначения ведущего специалиста (хронологически). */
    leadPeriods: ReturnType<typeof serializeAssignmentPeriods>,
    /** Ведущий специалист, действующий на сегодня (для таблиц и форм). */
    lead: { userId: string | null; userName: string | null },
  ) {
    return {
      id: category.id,
      code: category.code,
      name: category.name,
      leadSpecialistUserId: lead.userId,
      leadSpecialistName: lead.userName,
      leadPeriods,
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

  private ensureGlobalRow() {
    return this.prisma.salaryGlobalSetting.upsert({
      where: { id: 'singleton' },
      create: { id: 'singleton' },
      update: {},
    });
  }
}
