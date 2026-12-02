import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import {
  sortPeriods,
  validateContinuousChain,
} from '../../../common/utils/effective-periods.helper';
import { toNum } from '../salary.constants';
import {
  SaveSalaryEmployeeSalaryPeriodsDto,
  SaveSalaryEmployeeTransportPeriodsDto,
  SaveSalaryGlobalParamsDto,
  SaveSalarySalesPlanPeriodsDto,
} from '../dto/save-salary-global-settings.dto';
import { SaveSalaryCategoryRatesDto } from '../dto/salary-category.dto';
import {
  CATEGORY_RATE_KEYS,
  GLOBAL_PARAM_KEYS,
  PERSON_SELECT,
  type ParsedPeriodDates,
  assertNoOverlap,
  assertOwnIds,
  ensureCategory,
  parsePeriod,
  periodValueFields,
  pickValues,
  planValues,
  resolveUserId,
  serializePeriod,
  syncPeriods,
  userFullName,
} from './salary-settings-periods.helper';

/**
 * Запись датированных параметров расчёта з/п: общие параметры и ставки направлений
 * (непрерывная шкала), оклады, доплаты «транспортные» и планы продаж (периоды без пересечений).
 */
@Injectable()
export class SalaryPeriodSettingsService {
  constructor(private prisma: PrismaService) {}

  /** Общие параметры: полный список периодов (непрерывная шкала). */
  async saveGlobalParams(dto: SaveSalaryGlobalParamsDto) {
    const parsed = dto.periods.map((p, i) => parsePeriod(p, `Период параметров №${i + 1}`));
    const chainError = validateContinuousChain(parsed);
    if (chainError) throw new BadRequestException(chainError);
    const existing = await this.prisma.salaryGlobalParams.findMany({ select: { id: true } });
    assertOwnIds(parsed, new Set(existing.map((e) => e.id)), 'Общие параметры');
    const values = (period: (typeof parsed)[number]) => periodValueFields(period);
    await this.prisma.$transaction((tx) =>
      syncPeriods(tx, parsed, {
        removeMissing: (keepIds) =>
          tx.salaryGlobalParams.deleteMany({
            where: keepIds.length > 0 ? { id: { notIn: keepIds } } : {},
          }),
        update: (tx, period) =>
          tx.salaryGlobalParams.update({
            where: { id: period.id! },
            data: { ...values(period), ...this.dates(period) },
          }),
        create: (tx, period) =>
          tx.salaryGlobalParams.create({ data: { ...values(period), ...this.dates(period) } }),
      }),
    );
    const rows = await this.prisma.salaryGlobalParams.findMany();
    return this.listPeriods(rows, GLOBAL_PARAM_KEYS);
  }

  /** Ставки направления: полный список периодов (непрерывная шкала). */
  async saveCategoryRates(categoryId: string, dto: SaveSalaryCategoryRatesDto) {
    await ensureCategory(this.prisma, categoryId);
    const parsed = dto.periods.map((p, i) => parsePeriod(p, `Период ставок №${i + 1}`));
    const chainError = validateContinuousChain(parsed);
    if (chainError) throw new BadRequestException(chainError);
    const existing = await this.prisma.salaryCategoryRates.findMany({
      where: { categoryId },
      select: { id: true },
    });
    assertOwnIds(parsed, new Set(existing.map((e) => e.id)), 'Ставки направления');
    const values = (period: (typeof parsed)[number]) => periodValueFields(period);
    await this.prisma.$transaction((tx) =>
      syncPeriods(tx, parsed, {
        removeMissing: (keepIds) =>
          tx.salaryCategoryRates.deleteMany({
            where: { categoryId, ...(keepIds.length > 0 ? { id: { notIn: keepIds } } : {}) },
          }),
        update: (tx, period) =>
          tx.salaryCategoryRates.update({
            where: { id: period.id! },
            data: { ...values(period), ...this.dates(period) },
          }),
        create: (tx, period) =>
          tx.salaryCategoryRates.create({
            data: { categoryId, ...values(period), ...this.dates(period) },
          }),
      }),
    );
    const rows = await this.prisma.salaryCategoryRates.findMany({ where: { categoryId } });
    return this.listPeriods(rows, CATEGORY_RATE_KEYS);
  }

  /** Оклад сотрудника: полный список периодов (без пересечений). */
  async saveEmployeeSalaryPeriods(userId: string, dto: SaveSalaryEmployeeSalaryPeriodsDto) {
    await resolveUserId(this.prisma, userId);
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
            data: { monthlySalary: period.monthlySalary, ...this.dates(period) },
          }),
        create: (tx, period) =>
          tx.salaryEmployeeSalary.create({
            data: { userId, monthlySalary: period.monthlySalary, ...this.dates(period) },
          }),
      }),
    );
    return this.getUserPeriods('salary', userId);
  }

  async removeEmployeeSalaries(userId: string) {
    await this.prisma.salaryEmployeeSalary.deleteMany({ where: { userId } });
    return { ok: true };
  }

  /** Доплата «транспортные» сотрудника: полный список периодов (без пересечений). */
  async saveEmployeeTransportPeriods(userId: string, dto: SaveSalaryEmployeeTransportPeriodsDto) {
    await resolveUserId(this.prisma, userId);
    const parsed = dto.periods.map((p, i) => parsePeriod(p, `Период доплаты №${i + 1}`));
    assertNoOverlap(parsed, 'Периоды доплаты');
    const existing = await this.prisma.salaryEmployeeTransport.findMany({
      where: { userId },
      select: { id: true },
    });
    assertOwnIds(parsed, new Set(existing.map((e) => e.id)), 'Доплата «транспортные»');
    await this.prisma.$transaction((tx) =>
      syncPeriods(tx, parsed, {
        removeMissing: (keepIds) =>
          tx.salaryEmployeeTransport.deleteMany({
            where: { userId, ...(keepIds.length > 0 ? { id: { notIn: keepIds } } : {}) },
          }),
        update: (tx, period) =>
          tx.salaryEmployeeTransport.update({
            where: { id: period.id! },
            data: { monthlyAmount: period.monthlyAmount, ...this.dates(period) },
          }),
        create: (tx, period) =>
          tx.salaryEmployeeTransport.create({
            data: { userId, monthlyAmount: period.monthlyAmount, ...this.dates(period) },
          }),
      }),
    );
    return this.getUserPeriods('transport', userId);
  }

  async removeEmployeeTransports(userId: string) {
    await this.prisma.salaryEmployeeTransport.deleteMany({ where: { userId } });
    return { ok: true };
  }

  /** План продаж менеджера: полный список периодов (без пересечений). */
  async saveSalesPlanPeriods(userId: string, dto: SaveSalarySalesPlanPeriodsDto) {
    await resolveUserId(this.prisma, userId);
    const parsed = dto.periods.map((p, i) => parsePeriod(p, `Период плана №${i + 1}`));
    assertNoOverlap(parsed, 'Периоды плана');
    const existing = await this.prisma.salaryManagerSalesPlan.findMany({
      where: { userId },
      select: { id: true },
    });
    assertOwnIds(parsed, new Set(existing.map((e) => e.id)), 'План продаж');
    const values = (period: (typeof parsed)[number]) => periodValueFields(period);
    await this.prisma.$transaction((tx) =>
      syncPeriods(tx, parsed, {
        removeMissing: (keepIds) =>
          tx.salaryManagerSalesPlan.deleteMany({
            where: { userId, ...(keepIds.length > 0 ? { id: { notIn: keepIds } } : {}) },
          }),
        update: (tx, period) =>
          tx.salaryManagerSalesPlan.update({
            where: { id: period.id! },
            data: { ...values(period), ...this.dates(period) },
          }),
        create: (tx, period) =>
          tx.salaryManagerSalesPlan.create({
            data: { userId, ...values(period), ...this.dates(period) },
          }),
      }),
    );
    return this.getUserPeriods('plan', userId);
  }

  async removeSalesPlans(userId: string) {
    await this.prisma.salaryManagerSalesPlan.deleteMany({ where: { userId } });
    return { ok: true };
  }

  // --- Внутреннее ---

  /** Границы периода для записи в БД. */
  private dates(period: ParsedPeriodDates) {
    return { dateFrom: period.dateFrom, dateTo: period.dateTo };
  }

  /** Строки периодов → отсортированный список для ответа. */
  private listPeriods<K extends string>(
    rows: Array<{ id: string; dateFrom: Date | null; dateTo: Date | null }>,
    keys: readonly K[],
  ) {
    return sortPeriods(rows).map((row) => ({
      ...serializePeriod(row, pickValues(row as unknown as Record<string, unknown>, keys)),
    }));
  }

  /** Периоды оклада / доплаты / плана одного сотрудника с его ФИО. */
  private async getUserPeriods(kind: 'salary' | 'transport' | 'plan', userId: string) {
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
    if (kind === 'transport') {
      const rows = await this.prisma.salaryEmployeeTransport.findMany({ where: { userId } });
      return {
        userId,
        userName: userFullName(user),
        periods: sortPeriods(rows).map((row) =>
          serializePeriod(row, { monthlyAmount: toNum(row.monthlyAmount) }),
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
}
