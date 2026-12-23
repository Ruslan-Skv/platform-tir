import { SalaryDayBasis } from '@prisma/client';
import { type WorkDayCalendar } from '../../../work-schedule/work-day.utils';
import { round2, toDateIso } from '../salary.constants';
import { type SalaryRateResolver } from './salary-rate-resolver';

/** Часть начисления месячной суммы: дни с одним и тем же её значением (сумма могла меняться внутри периода). */
export type DailyAccrualPart = {
  dateFrom: string;
  dateTo: string;
  /** Месячная сумма, действовавшая в эти дни. */
  monthlyAmount: number;
  /** На сколько долей делится месячная сумма: дней в месяце или рабочих дней по графику. */
  divisor: number;
  days: number;
  amount: number;
};

/** Часть до округления: сумма копится по дням без округления. */
type RawPart = Omit<DailyAccrualPart, 'amount'> & { raw: number };

/** Число дней в месяце этой даты. */
export function daysInMonthOf(date: Date): number {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
}

/**
 * Делитель дневной доли оклада сотрудника на день — для начисления и для стоимости прогула:
 * дней в месяце этого дня либо, когда оклад на этот день делится по рабочим дням, рабочих
 * дней месяца по графику сотрудника (нерабочий день — 0: по нему не начисляется
 * и прогулом он не бывает).
 */
export function salaryDivisorAt(
  resolver: Pick<SalaryRateResolver, 'salaryDayBasisAt'>,
  calendars: ReadonlyMap<string, WorkDayCalendar>,
  userId: string,
  day: Date,
): number {
  if (resolver.salaryDayBasisAt(userId, day) !== SalaryDayBasis.WORK_DAYS) {
    return daysInMonthOf(day);
  }
  const calendar = calendars.get(userId);
  return calendar?.isWorkDay(day) ? calendar.workDaysInMonth(day) : 0;
}

/**
 * Начисление месячной суммы по дням периода (оклад, доплата «транспортные»):
 * за каждый день — 1/N суммы, действующей на этот день (N — делитель дня, по умолчанию
 * дней в месяце этого дня); будущие дни не начисляются — сумма считается по сегодняшний
 * день включительно. Дни с делителем 0 не начисляются и не разрывают части (выходные
 * и праздники при делении по рабочим дням графика).
 * Возвращает начисление целиком (без удержаний) и расшифровку по периодам суммы.
 * Суммы округляются до копеек один раз — по накопленным без округления дневным долям.
 */
export function accrueByDays(input: {
  from: Date;
  to: Date;
  /** Начало сегодняшнего дня UTC: дни после него не начисляются. */
  todayUtc: number;
  /** Месячная сумма, действующая на день; 0 — суммы на этот день нет. */
  monthlyAt: (day: Date) => number;
  /** Делитель дневной доли дня; 0 — день не начисляется (по умолчанию — дней в месяце этого дня). */
  divisorAt?: (day: Date) => number;
}): { parts: DailyAccrualPart[]; amount: number } {
  const { from, to, todayUtc, monthlyAt } = input;
  const divisorAt = input.divisorAt ?? daysInMonthOf;
  let amount = 0;
  const rawParts: RawPart[] = [];
  /** Предыдущий начисляемый день периода: часть продолжается, только если он входил в неё. */
  let previousIso: string | null = null;
  const day = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  const end = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate()));
  while (day.getTime() <= end.getTime()) {
    if (day.getTime() > todayUtc) break;
    const iso = toDateIso(day) ?? '';
    const divisor = divisorAt(day);
    if (divisor > 0) {
      const monthlyAmount = monthlyAt(day);
      if (monthlyAmount > 0) {
        const dayAmount = monthlyAmount / divisor;
        amount += dayAmount;
        const last = rawParts[rawParts.length - 1];
        if (
          last &&
          last.monthlyAmount === monthlyAmount &&
          last.divisor === divisor &&
          last.dateTo === previousIso
        ) {
          last.dateTo = iso;
          last.days += 1;
          last.raw += dayAmount;
        } else {
          rawParts.push({
            dateFrom: iso,
            dateTo: iso,
            monthlyAmount,
            divisor,
            days: 1,
            raw: dayAmount,
          });
        }
      }
      previousIso = iso;
    }
    day.setUTCDate(day.getUTCDate() + 1);
  }
  const parts = rawParts.map(({ raw, ...part }) => ({ ...part, amount: round2(raw) }));
  return { parts, amount };
}
