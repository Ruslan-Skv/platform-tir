import { Injectable } from '@nestjs/common';
import { SalaryDayBasis } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { type WorkDayCalendar } from '../../../work-schedule/work-day.utils';
import { WorkDayScheduleCalendarService } from '../../work-days/services/work-day-schedule-calendar.service';
import { WorkDayJournalService } from '../../work-days/services/work-day-journal.service';
import { fromDateIso, round2, toDateIso } from '../salary.constants';
import { accrueByDays, salaryDivisorAt } from './salary-daily-accrual.helper';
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

/** Часть оклада за период: дни с одним и тем же окладом и делителем (оклад мог меняться внутри периода). */
export type SalaryAccrualPart = {
  dateFrom: string;
  dateTo: string;
  monthlySalary: number;
  /** На сколько долей делится оклад в эти дни: дней в месяце или рабочих дней месяца по графику. */
  divisor: number;
  days: number;
  amount: number;
};

/** Оклад сотрудника за период: начисление по дням и удержания за нарушения режима. */
export type SalaryEmployeePayout = {
  userId: string;
  userName: string | null;
  /** Оклад, действующий на последний начисленный день периода. */
  monthlySalary: number;
  /** Способ деления оклада на дневные доли, действующий на последний начисленный день периода
   *  (внутри периода мог меняться — делитель каждого куска есть в расшифровке parts). */
  dayBasis: SalaryDayBasis;
  /** Число начисленных дней: календарных либо рабочих по графику. */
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

/**
 * Оклады сотрудников за период расчёта з/п:
 *  - за каждый день периода начисляется дневная доля оклада, действующего на этот день;
 *    способ деления — свой на период оклада: по календарным дням (оклад / дней в месяце,
 *    за каждый день месяца) или по рабочим дням графика (оклад / рабочих дней в месяце,
 *    за каждый рабочий день по графику сотрудника из настроек рабочих дней; выходные
 *    и праздники не начисляются, но за полный месяц выходит весь оклад);
 *    будущие дни не начисляются — оклад считается по сегодняшний день включительно;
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
    private scheduleCalendars: WorkDayScheduleCalendarService,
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

    // Графики сотрудников нужны, только если чей-то оклад в периоде делится по рабочим дням
    const calendars = resolver.hasWorkDaysBasisIn(from, to)
      ? await this.scheduleCalendars.getCalendars(userIds, from, to)
      : new Map<string, WorkDayCalendar>();
    /** Делитель дневной доли оклада на день — общий для начисления и для стоимости прогула. */
    const divisorOf = (userId: string, day: Date) =>
      salaryDivisorAt(resolver, calendars, userId, day);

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
    // из оклада удерживается дневная доля на дату прогула — оклад / делитель способа
    // деления, действующего на этот день (дней в месяце либо рабочих дней месяца по графику).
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
      const divisor = divisorOf(row.userId, workDate);
      const daySalary = divisor > 0 ? resolver.salaryAt(row.userId, workDate) / divisor : 0;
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
      // Начисление по дням: дневная доля оклада на каждый день периода (не позже сегодняшнего)
      const accrued = accrueByDays({
        from,
        to,
        todayUtc,
        monthlyAt: (day) => resolver.salaryAt(userId, day),
        divisorAt: (day) => divisorOf(userId, day),
      });
      const parts: SalaryAccrualPart[] = accrued.parts.map((part) => ({
        dateFrom: part.dateFrom,
        dateTo: part.dateTo,
        monthlySalary: part.monthlyAmount,
        divisor: part.divisor,
        days: part.days,
        amount: part.amount,
      }));
      // Способ деления — на последний начисленный день периода; без начисления — на начало периода
      const basisDate = parts.length > 0 ? fromDateIso(parts[parts.length - 1]!.dateTo) : from;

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
        dayBasis: resolver.salaryDayBasisAt(userId, basisDate),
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
        amount: round2(Math.max(0, accrued.amount - penalty - autoClosePenalty - truancyDeduction)),
      };
    });
    return { salaries, salariesTotal: round2(salaries.reduce((sum, s) => sum + s.amount, 0)) };
  }
}
