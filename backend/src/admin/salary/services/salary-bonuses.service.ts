import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { DP_MANUAL_DIRECTION_OTHER } from '../../../common/config/package-direction-registry.config';
import {
  ManagerSubstitutionPeriod,
  substituteManagerIdAt,
} from '../../../common/utils/manager-substitutions.helper';
import { round2, toNum } from '../salary.constants';
import { SalaryRateResolver } from './salary-rate-resolver';

/** Премия за место по итогам продаж за завершённый месяц (журнал ДП). */
export type SalesPlaceBonus = {
  userId: string;
  userName: string | null;
  month: string;
  place: number;
  salesAmount: number;
  amount: number;
};

/** Премия за достижение порога плана продаж (% от з/п менеджера по договорам). */
export type SalesPlanBonus = {
  userId: string;
  userName: string | null;
  month: string;
  salesAmount: number;
  reachedTiers: number;
  percent: number;
  baseAmount: number;
  amount: number;
};

/** Премия «QR + Н»: терминал < 50% продаж → процент от остальных продаж. */
export type CashQrBonus = {
  userId: string;
  userName: string | null;
  month: string;
  totalSales: number;
  terminalSales: number;
  otherSales: number;
  terminalShare: number;
  amount: number;
};

/** Строка расчёта по договору — источник з/п менеджера для премии за план. */
type ContractRowForPlan = {
  managerId: string | null;
  signedAt: string | null;
  closedAt: string | null;
  extraBills: Array<{ date: string | null; amount: number; percent: number }>;
  parts: { sign: number; close: number };
};

/**
 * Премии менеджеров по итогам продаж за полностью завершённые месяцы периода:
 *  - за призовые места (1–3) по объёму продаж месяца — фикс из настроек,
 *    только при продажах не ниже минимального уровня;
 *  - за достижение порогов плана продаж — % от з/п менеджера по договорам
 *    за месяц (без оклада и других премий), по самому высокому порогу;
 *  - «QR + Н» — если терминал даёт менее 50% продаж месяца, установленный
 *    в настройках процент от остальных.
 * Премии за места, минимум, «QR + Н» и план менеджера берутся на последний день
 * завершённого месяца.
 */
@Injectable()
export class SalaryBonusesService {
  constructor(private prisma: PrismaService) {}

  async calculate(input: {
    resolver: SalaryRateResolver;
    from: Date;
    to: Date;
    todayUtc: number;
    /** Строки расчёта по договорам за период (база премии за план). */
    rows: ContractRowForPlan[];
    employeeId?: string;
    /** Подмены менеджеров периода: продажи и доли з/п отсутствующего за
     *  дату события/платежа засчитываются подменяющему. */
    substitutions?: ManagerSubstitutionPeriod[];
  }): Promise<{
    salesBonuses: SalesPlaceBonus[];
    salesBonusesTotal: number;
    salesPlanBonuses: SalesPlanBonus[];
    salesPlanBonusesTotal: number;
    cashQrBonuses: CashQrBonus[];
    cashQrBonusesTotal: number;
  }> {
    const { resolver, from, to, todayUtc, rows, employeeId } = input;
    const substitutions = input.substitutions ?? [];
    const months = [...this.completedMonths(from, to, todayUtc)];

    // --- Премии за места по итогам продаж (журнал ДП): места и минимум — на конец месяца. ---

    const salesBonuses: SalesPlaceBonus[] = [];
    for (const { monthStart, monthEnd } of months) {
      const params = resolver.globalParamsAt(monthEnd);
      const bonusByPlace = [
        params.salesBonusFirstPlace,
        params.salesBonusSecondPlace,
        params.salesBonusThirdPlace,
      ];
      if (!bonusByPlace.some((b) => b > 0)) continue;
      const ranked = (await this.monthSalesByManager(monthStart, substitutions))
        .filter((row) => row.salesAmount > 0 && row.salesAmount >= params.salesBonusMinSales)
        .sort((a, b) => b.salesAmount - a.salesAmount);
      const winners = ranked.slice(0, 3);
      const nameById = await this.userNames(winners.map((w) => w.userId));
      winners.forEach((winner, index) => {
        const amount = bonusByPlace[index] ?? 0;
        if (amount <= 0) return;
        if (employeeId && winner.userId !== employeeId) return;
        salesBonuses.push({
          userId: winner.userId,
          userName: nameById.get(winner.userId) ?? null,
          month: this.monthKey(monthStart),
          place: index + 1,
          salesAmount: round2(winner.salesAmount),
          amount: round2(amount),
        });
      });
    }
    const salesBonusesTotal = round2(salesBonuses.reduce((sum, b) => sum + b.amount, 0));

    // --- Премии за выполнение плана продаж: порог объёма за месяц → % от з/п
    // менеджера по договорам за этот месяц. Планы устанавливаются индивидуально
    // на каждого менеджера и берутся на конец месяца. Проценты порогов не
    // суммируются — премия считается по самому высокому достигнутому порогу. ---

    // З/п менеджеров по договорам в разрезе месяцев: доли при заключении/закрытия
    // и доп. соглашения относятся к месяцам своих дат. На дату события действует
    // подмена — тогда доля уходит подменяющему.
    const managerPartsByMonth = new Map<string, number>();
    const partsBuiltFor = new Set<string>();
    const buildManagerParts = (monthKeyStr: string) => {
      if (partsBuiltFor.has(monthKeyStr)) return;
      partsBuiltFor.add(monthKeyStr);
      for (const row of rows) {
        if (!row.managerId) continue;
        const add = (iso: string | null, value: number) => {
          const key = iso ? iso.slice(0, 7) : null;
          if (!key || key !== monthKeyStr || value === 0) return;
          const date = new Date(iso as string);
          const userId = substituteManagerIdAt(substitutions, row.managerId, date) ?? row.managerId;
          const mapKey = `${userId}|${key}`;
          managerPartsByMonth.set(mapKey, round2((managerPartsByMonth.get(mapKey) ?? 0) + value));
        };
        add(row.signedAt, row.parts.sign);
        add(row.closedAt, row.parts.close);
        for (const bill of row.extraBills) {
          add(bill.date, round2(bill.amount * (bill.percent / 100)));
        }
      }
    };

    const salesPlanBonuses: SalesPlanBonus[] = [];
    for (const { monthStart, monthEnd } of months) {
      const monthKeyStr = this.monthKey(monthStart);
      const monthManagers = await this.monthSalesByManager(monthStart, substitutions);
      const candidates = monthManagers
        .map((candidate) => ({
          candidate,
          tiers: resolver.planTiersAt(candidate.userId, monthEnd),
        }))
        .filter(
          (
            item,
          ): item is {
            candidate: (typeof monthManagers)[number];
            tiers: NonNullable<typeof item.tiers>;
          } => !!item.tiers && item.tiers.length > 0,
        );
      if (candidates.length === 0) continue;
      buildManagerParts(monthKeyStr);
      const nameById = await this.userNames(candidates.map((c) => c.candidate.userId));
      for (const { candidate, tiers } of candidates) {
        if (employeeId && candidate.userId !== employeeId) continue;
        const reached = tiers.filter((tier) => candidate.salesAmount >= tier.threshold);
        if (reached.length === 0) continue;
        const baseAmount = managerPartsByMonth.get(`${candidate.userId}|${monthKeyStr}`) ?? 0;
        if (baseAmount <= 0) continue;
        const percent = reached[reached.length - 1]!.percent;
        salesPlanBonuses.push({
          userId: candidate.userId,
          userName: nameById.get(candidate.userId) ?? null,
          month: monthKeyStr,
          salesAmount: round2(candidate.salesAmount),
          reachedTiers: reached.length,
          percent,
          baseAmount,
          amount: round2((baseAmount * percent) / 100),
        });
      }
    }
    const salesPlanBonusesTotal = round2(salesPlanBonuses.reduce((sum, b) => sum + b.amount, 0));

    // --- Премия «QR + Н»: терминал < 50% продаж месяца → установленный
    // в настройках на конец месяца процент от остальных (не через терминал: наличные,
    // QR, счёт, перевод на ЛК, банк-приложение). ---

    const cashQrBonuses: CashQrBonus[] = [];
    for (const { monthStart, monthEnd } of months) {
      const params = resolver.globalParamsAt(monthEnd);
      if (!params.cashQrBonusEnforced || params.cashQrBonusPercent <= 0) continue;
      // Группировка по менеджеру и способу с учётом подмены: на дату платежа
      // продажи отсутствующего менеджера засчитываются подменяющему.
      const formRows = await this.prisma.moneyMovement.findMany({
        where: {
          deletedAt: null,
          managerId: { not: null },
          paymentDate: { gte: monthStart, lte: monthEnd },
          direction: { not: DP_MANUAL_DIRECTION_OTHER },
        },
        select: { managerId: true, paymentForm: true, amount: true, paymentDate: true },
      });
      const totals = new Map<string, { total: number; terminal: number }>();
      for (const row of formRows) {
        const userId = (substituteManagerIdAt(substitutions, row.managerId, row.paymentDate) ??
          row.managerId) as string;
        const agg = totals.get(userId) ?? { total: 0, terminal: 0 };
        const amount = toNum(row.amount);
        agg.total += amount;
        if (row.paymentForm === 'TERMINAL') agg.terminal += amount;
        totals.set(userId, agg);
      }
      const winners = [...totals.entries()].filter(
        ([, v]) => v.total > 0 && v.terminal < v.total * 0.5,
      );
      const nameById = await this.userNames(winners.map(([id]) => id));
      for (const [userId, v] of winners) {
        if (employeeId && userId !== employeeId) continue;
        const otherSales = round2(v.total - v.terminal);
        const amount = round2((otherSales * params.cashQrBonusPercent) / 100);
        if (amount <= 0) continue;
        cashQrBonuses.push({
          userId,
          userName: nameById.get(userId) ?? null,
          month: this.monthKey(monthStart),
          totalSales: round2(v.total),
          terminalSales: round2(v.terminal),
          otherSales,
          terminalShare: round2((v.terminal / v.total) * 100),
          amount,
        });
      }
    }
    const cashQrBonusesTotal = round2(cashQrBonuses.reduce((sum, b) => sum + b.amount, 0));

    return {
      salesBonuses,
      salesBonusesTotal,
      salesPlanBonuses,
      salesPlanBonusesTotal,
      cashQrBonuses,
      cashQrBonusesTotal,
    };
  }

  /** Первые дни полностью завершённых месяцев, пересекающихся с периодом. */
  private *completedMonths(from: Date, to: Date, todayUtc: number) {
    const month = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1));
    const periodEnd = Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate());
    while (month.getTime() <= periodEnd) {
      const monthStart = new Date(month);
      const monthEnd = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0));
      // Премия начисляется сразу после завершения месяца: текущий месяц не участвует.
      if (monthEnd.getTime() < todayUtc) yield { monthStart, monthEnd };
      month.setUTCMonth(month.getUTCMonth() + 1);
    }
  }

  /** Продажи менеджеров за месяц по журналу ДП (без «Прочего» и удалённых).
   *  На дату платежа действует подмена: договоры отсутствующего менеджера
   *  засчитываются подменяющему, поэтому агрегируем в коде, а не groupBy. */
  private async monthSalesByManager(
    monthStart: Date,
    substitutions: ManagerSubstitutionPeriod[] = [],
  ) {
    const end = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 0));
    const rows = await this.prisma.moneyMovement.findMany({
      where: {
        deletedAt: null,
        managerId: { not: null },
        paymentDate: { gte: monthStart, lte: end },
        direction: { not: DP_MANUAL_DIRECTION_OTHER },
      },
      select: { managerId: true, amount: true, paymentDate: true },
    });
    const sums = new Map<string, number>();
    for (const row of rows) {
      const userId = (substituteManagerIdAt(substitutions, row.managerId, row.paymentDate) ??
        row.managerId) as string;
      sums.set(userId, (sums.get(userId) ?? 0) + toNum(row.amount));
    }
    return [...sums.entries()].map(([userId, salesAmount]) => ({
      userId,
      salesAmount: round2(salesAmount),
    }));
  }

  /** id → ФИО по списку пользователей. */
  private async userNames(userIds: string[]) {
    const users = userIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, firstName: true, lastName: true },
        })
      : [];
    return new Map(
      users.map((u) => [u.id, [u.lastName, u.firstName].filter(Boolean).join(' ').trim() || null]),
    );
  }

  private monthKey(monthStart: Date): string {
    return `${monthStart.getUTCFullYear()}-${String(monthStart.getUTCMonth() + 1).padStart(2, '0')}`;
  }
}
