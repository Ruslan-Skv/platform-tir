import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { WorkDayJournalService } from '../../work-days/services/work-day-journal.service';
import { round2, toDateIso } from '../salary.constants';
import { type SalaryRateResolver } from './salary-rate-resolver';

/** Расшифровка одного удержания из оклада: за что, когда и на какую сумму. */
export type SalaryDeduction = {
  /** Дата события (YYYY-MM-DD). */
  date: string;
  /** Опоздание / ранний уход / автозакрытие дня / прогул. */
  kind: 'LATE' | 'EARLY_LEAVE' | 'AUTO_CLOSE' | 'TRUANCY';
  /** На сколько минут (для опоздания и раннего ухода, уже за вычетом льготных 10 минут). */
  minutes: number | null;
  amount: number;
};

/** Часть оклада за период: дни с одним и тем же окладом (оклад мог меняться внутри периода). */
export type SalaryAccrualPart = {
  dateFrom: string;
  dateTo: string;
  monthlySalary: number;
  days: number;
  amount: number;
};

/** Оклад сотрудника за период: начисление по дням и удержания за нарушения режима. */
export type SalaryEmployeePayout = {
  userId: string;
  userName: string | null;
  /** Оклад, действующий на последний начисленный день периода. */
  monthlySalary: number;
  days: number;
  violationsCount: number;
  penalty: number;
  autoCloseCount: number;
  autoClosePenalty: number;
  truancyDays: number;
  truancyDeduction: number;
  /** Расшифровка удержаний по событиям (дата, основание, сумма). */
  deductions: SalaryDeduction[];
  /** Начисление по периодам оклада (несколько, если оклад менялся внутри периода). */
  parts: SalaryAccrualPart[];
  amount: number;
};

type DeductionKind = SalaryDeduction['kind'];

function daysInMonthOf(date: Date): number {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
}

/**
 * Оклады сотрудников за период расчёта з/п:
 *  - за каждый день периода начисляется 1/N оклада, действующего на этот день
 *    (N — дней в месяце этого дня); будущие дни не начисляются — оклад считается
 *    по сегодняшний день включительно;
 *  - при включённом на дату события контроле режима — удержание за каждое
 *    опоздание/ранний уход (сумма удержания — на дату события);
 *  - при включённом на дату учёте автозакрытий — удержание за каждый рабочий день,
 *    закрытый автоматически по истечении срока;
 *  - при включённом на дату учёте прогулов — удержание дневной доли оклада за каждый прогул
 *    (прошедший рабочий день по графику без явки и без согласованного выходного).
 */
@Injectable()
export class SalaryEmployeeSalariesService {
  constructor(
    private prisma: PrismaService,
    private workDayJournal: WorkDayJournalService,
  ) {}

  async calculate(input: {
    resolver: SalaryRateResolver;
    from: Date;
    to: Date;
    todayUtc: number;
  }): Promise<{ salaries: SalaryEmployeePayout[]; salariesTotal: number }> {
    const { resolver, from, to, todayUtc } = input;
    const users = resolver.salaryUsers();
    if (users.length === 0) return { salaries: [], salariesTotal: 0 };
    const userIds = users.map((u) => u.userId);

    // Все нарушения считаются только по дням, вошедшим в начисление оклада
    // (не позже сегодняшнего дня).
    const penaltyUntil = new Date(
      Math.min(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate()), todayUtc),
    );
    // Если контроль нигде в периоде не включён — события этого вида не запрашиваем
    const workModeOn = resolver.enforcedIn('workModeEnforced', from, penaltyUntil);
    const autoCloseOn = resolver.enforcedIn('autoCloseEnforced', from, penaltyUntil);
    const truancyOn = resolver.enforcedIn('truancyEnforced', from, to);

    // Прощённые суперадмином нарушения (сбой приложения и т.п.) не учитываются
    // при расчёте удержаний. Ключ: «userId|дата|вид нарушения».
    const excusedKeys = new Set<string>();
    const hasExcuse = (userId: string, date: Date, kind: DeductionKind) =>
      excusedKeys.has(`${userId}|${toDateIso(date)}|${kind}`);
    if (workModeOn || autoCloseOn || truancyOn) {
      const excuses = await this.prisma.workDayExcuse.findMany({
        where: { userId: { in: userIds }, workDate: { gte: from, lte: penaltyUntil } },
        select: { userId: true, workDate: true, kind: true },
      });
      for (const excuse of excuses) {
        const iso = toDateIso(excuse.workDate);
        if (iso) excusedKeys.add(`${excuse.userId}|${iso}|${excuse.kind}`);
      }
    }

    // Удержания по событиям: сумма и сам факт удержания — по настройкам на дату события
    const deductionsByUser = new Map<string, SalaryDeduction[]>();
    const addDeduction = (userId: string, deduction: SalaryDeduction) => {
      const list = deductionsByUser.get(userId) ?? [];
      list.push(deduction);
      deductionsByUser.set(userId, list);
    };

    // Контроль режима работы: за каждое опоздание/убытие раньше графика удерживается
    // сумма из настроек (lateMinutes/earlyLeaveMinutes уже учитывают льготные 10 минут
    // и согласованные заявки).
    const violations = workModeOn
      ? await this.prisma.workDay.findMany({
          where: {
            userId: { in: userIds },
            workDate: { gte: from, lte: penaltyUntil },
            OR: [{ lateMinutes: { gt: 0 } }, { earlyLeaveMinutes: { gt: 0 } }],
          },
          select: { userId: true, workDate: true, lateMinutes: true, earlyLeaveMinutes: true },
        })
      : [];
    for (const v of violations) {
      const params = resolver.globalParamsAt(v.workDate);
      if (!params.workModeEnforced) continue;
      const late = v.lateMinutes > 0 && !hasExcuse(v.userId, v.workDate, 'LATE');
      const early = v.earlyLeaveMinutes > 0 && !hasExcuse(v.userId, v.workDate, 'EARLY_LEAVE');
      const date = toDateIso(v.workDate);
      if (!date) continue;
      if (late) {
        addDeduction(v.userId, {
          date,
          kind: 'LATE',
          minutes: v.lateMinutes,
          amount: round2(params.workModePenaltyRub),
        });
      }
      if (early) {
        addDeduction(v.userId, {
          date,
          kind: 'EARLY_LEAVE',
          minutes: v.earlyLeaveMinutes,
          amount: round2(params.workModePenaltyRub),
        });
      }
    }

    // Учёт автозакрытий: за каждый рабочий день, закрытый автоматически
    // по истечении срока (сотрудник не закрыл день сам), удерживается сумма
    // из настроек.
    const autoClosed = autoCloseOn
      ? await this.prisma.workDay.findMany({
          where: {
            userId: { in: userIds },
            workDate: { gte: from, lte: penaltyUntil },
            status: 'AUTO_CLOSED',
          },
          select: { userId: true, workDate: true },
        })
      : [];
    for (const day of autoClosed) {
      const params = resolver.globalParamsAt(day.workDate);
      if (!params.autoCloseEnforced || hasExcuse(day.userId, day.workDate, 'AUTO_CLOSE')) continue;
      const date = toDateIso(day.workDate);
      if (!date) continue;
      addDeduction(day.userId, {
        date,
        kind: 'AUTO_CLOSE',
        minutes: null,
        amount: round2(params.autoClosePenaltyRub),
      });
    }

    // Учёт прогулов: за каждый прогул (прошедший рабочий день по графику без явки
    // и без согласованного выходного/отпуска — как в журнале рабочих дней)
    // из оклада удерживается дневная доля (оклад на дату прогула / дней в месяце этого дня).
    // Существующие записи рабочих дней обязательны: без них журнал сочтёт
    // прогулом каждый рабочий день по графику.
    let journalRows: Awaited<ReturnType<WorkDayJournalService['attachRequests']>> = [];
    if (truancyOn) {
      const records = await this.prisma.workDay.findMany({
        where: { userId: { in: userIds }, workDate: { gte: from, lte: to } },
        include: {
          user: { select: { id: true, email: true, firstName: true, lastName: true, role: true } },
          office: { select: { id: true, name: true } },
          absences: { orderBy: { startedAt: 'asc' } },
        },
      });
      journalRows = await this.workDayJournal.attachRequests(records, {
        dateFrom: toDateIso(from) ?? undefined,
        dateTo: toDateIso(to) ?? undefined,
      });
    }
    const truancyByUser = new Map<string, Date[]>();
    for (const row of journalRows) {
      if (row.truancyOnly !== true) continue;
      if (!userIds.includes(row.userId)) continue;
      const workDate = new Date(
        Date.UTC(
          row.workDate.getUTCFullYear(),
          row.workDate.getUTCMonth(),
          row.workDate.getUTCDate(),
        ),
      );
      // Прогул уменьшает только уже начисленную часть оклада (не будущие дни).
      if (workDate.getTime() > todayUtc) continue;
      const params = resolver.globalParamsAt(workDate);
      if (!params.truancyEnforced || hasExcuse(row.userId, workDate, 'TRUANCY')) continue;
      const daySalary = resolver.salaryAt(row.userId, workDate) / daysInMonthOf(workDate);
      if (daySalary <= 0) continue;
      const list = truancyByUser.get(row.userId) ?? [];
      list.push(workDate);
      truancyByUser.set(row.userId, list);
      addDeduction(row.userId, {
        date: toDateIso(workDate) ?? '',
        kind: 'TRUANCY',
        minutes: null,
        amount: round2(daySalary),
      });
    }

    const salaries = users.map((user): SalaryEmployeePayout => {
      const userId = user.userId;
      // Начисление по дням: оклад на каждый день периода (не позже сегодняшнего)
      let amount = 0;
      const parts: SalaryAccrualPart[] = [];
      const day = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
      const end = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate()));
      while (day.getTime() <= end.getTime()) {
        if (day.getTime() > todayUtc) break;
        const monthlySalary = resolver.salaryAt(userId, day);
        if (monthlySalary > 0) {
          const dayAmount = monthlySalary / daysInMonthOf(day);
          amount += dayAmount;
          const iso = toDateIso(day) ?? '';
          const last = parts[parts.length - 1];
          if (last && last.monthlySalary === monthlySalary) {
            last.dateTo = iso;
            last.days += 1;
            last.amount = round2(last.amount + dayAmount);
          } else {
            parts.push({
              dateFrom: iso,
              dateTo: iso,
              monthlySalary,
              days: 1,
              amount: round2(dayAmount),
            });
          }
        }
        day.setUTCDate(day.getUTCDate() + 1);
      }

      const deductions = (deductionsByUser.get(userId) ?? [])
        .slice()
        .sort((a, b) => a.date.localeCompare(b.date));
      const sum = (kind: DeductionKind) =>
        round2(deductions.filter((d) => d.kind === kind).reduce((s, d) => s + d.amount, 0));
      const penalty = sum('LATE') + sum('EARLY_LEAVE');
      const autoClosePenalty = sum('AUTO_CLOSE');
      const truancyDeduction = sum('TRUANCY');
      return {
        userId,
        userName: [user.lastName, user.firstName].filter(Boolean).join(' ').trim() || null,
        monthlySalary: parts[parts.length - 1]?.monthlySalary ?? 0,
        days: parts.reduce((s, p) => s + p.days, 0),
        violationsCount: deductions.filter((d) => d.kind === 'LATE' || d.kind === 'EARLY_LEAVE')
          .length,
        penalty,
        autoCloseCount: deductions.filter((d) => d.kind === 'AUTO_CLOSE').length,
        autoClosePenalty,
        truancyDays: truancyByUser.get(userId)?.length ?? 0,
        truancyDeduction,
        deductions,
        parts,
        amount: round2(Math.max(0, amount - penalty - autoClosePenalty - truancyDeduction)),
      };
    });
    return { salaries, salariesTotal: round2(salaries.reduce((sum, s) => sum + s.amount, 0)) };
  }
}
