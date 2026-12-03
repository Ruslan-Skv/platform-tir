import { round2 } from '../salary.constants';
import { type DailyAccrualPart, accrueByDays } from './salary-daily-accrual.helper';
import { type SalaryRateResolver } from './salary-rate-resolver';

/** Доплата «транспортные» сотрудника за период: начисление по дням и расшифровка. */
export type SalaryTransportAllowance = {
  userId: string;
  userName: string | null;
  /** Месячная сумма доплаты, действующая на последний начисленный день периода. */
  monthlyAmount: number;
  days: number;
  /** Начисление по периодам доплаты (несколько, если сумма менялась внутри периода). */
  parts: DailyAccrualPart[];
  amount: number;
};

/**
 * Доплата «транспортные» за период расчёта з/п. Месячная сумма у каждого сотрудника
 * своя и действует на период; начисляется по календарным дням — за каждый день 1/N суммы,
 * действующей на этот день (N — число дней в месяце этого дня), по сегодняшний день включительно.
 * Способ деления оклада на дневные доли на доплату не распространяется; удержания из оклада
 * (режим работы, автозакрытия, прогулы) — тоже.
 */
export function calculateTransportAllowances(input: {
  resolver: SalaryRateResolver;
  from: Date;
  to: Date;
  todayUtc: number;
}): { transportAllowances: SalaryTransportAllowance[]; transportAllowancesTotal: number } {
  const { resolver, from, to, todayUtc } = input;
  const transportAllowances = resolver.transportUsers().map((user): SalaryTransportAllowance => {
    const { parts, amount } = accrueByDays({
      from,
      to,
      todayUtc,
      monthlyAt: (day) => resolver.transportAt(user.userId, day),
    });
    return {
      userId: user.userId,
      userName: [user.lastName, user.firstName].filter(Boolean).join(' ').trim() || null,
      monthlyAmount: parts[parts.length - 1]?.monthlyAmount ?? 0,
      days: parts.reduce((s, p) => s + p.days, 0),
      parts,
      amount: round2(amount),
    };
  });
  return {
    transportAllowances,
    transportAllowancesTotal: round2(transportAllowances.reduce((sum, t) => sum + t.amount, 0)),
  };
}
