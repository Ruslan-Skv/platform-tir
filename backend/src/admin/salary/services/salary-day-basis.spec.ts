import { SalaryDayBasis } from '@prisma/client';
import { buildWorkDayCalendar, type WorkDayCalendar } from '../../../work-schedule/work-day.utils';
import { accrueByDays, salaryDivisorAt } from './salary-daily-accrual.helper';
import { SalaryRateResolver } from './salary-rate-resolver';

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
/** Начало дня по UTC — как todayUtc в расчёте з/п. */
const startOfDay = (iso: string) => day(iso).getTime();

/** Период оклада сотрудника (в БД — строка salary_employee_salaries). */
const salary = (
  userId: string,
  dateFrom: string | null,
  dateTo: string | null,
  monthlySalary: number,
  dayBasis: SalaryDayBasis = SalaryDayBasis.CALENDAR_DAYS,
) => ({
  id: `s-${userId}-${dateFrom ?? 'start'}`,
  userId,
  dateFrom: dateFrom ? day(dateFrom) : null,
  dateTo: dateTo ? day(dateTo) : null,
  monthlySalary,
  dayBasis,
  user: { id: userId, firstName: 'Имя', lastName: `Фамилия-${userId}` },
});

function resolverWith(salaries: ReturnType<typeof salary>[]) {
  return new SalaryRateResolver({
    params: [],
    rates: [],
    rules: [],
    salaries,
    transports: [],
    plans: [],
    assignments: [],
  } as unknown as ConstructorParameters<typeof SalaryRateResolver>[0]);
}

/** Календарь сотрудника u1 по графику офиса пн–пт 09:00–18:00 с учётом праздников «ГГГГ-ММ-ДД». */
function calendarsOf(holidays: string[] = []): Map<string, WorkDayCalendar> {
  const calendar = buildWorkDayCalendar({
    user: { workDaySchedulePeriods: [] },
    office: {
      workDayStartTime: '09:00',
      workDayEndTime: '18:00',
      workDaysOfWeek: [1, 2, 3, 4, 5],
      gracePeriodMinutes: 10,
      workDayWeeklySchedule: null,
    },
    settings: { defaultGracePeriodMinutes: 10 },
    holidays: new Set(holidays),
  });
  return new Map([['u1', calendar]]);
}

// Декабрь 2026 начинается во вторник: при пн–пт в нём 23 рабочих дня, с 1 по 15 — 11.

describe('salaryDivisorAt — делитель дневной доли оклада на день', () => {
  it('оклад по календарным дням: делитель — дней в месяце, выходные считаются', () => {
    const resolver = resolverWith([salary('u1', null, null, 46000)]);
    const divisor = (iso: string) => salaryDivisorAt(resolver, calendarsOf(), 'u1', day(iso));
    expect(divisor('2026-12-05')).toBe(31);
    expect(divisor('2026-11-30')).toBe(30);
    expect(divisor('2027-02-10')).toBe(28);
  });

  it('оклад по рабочим дням графика: рабочий день делится на рабочие дни месяца, выходной — 0', () => {
    const resolver = resolverWith([salary('u1', null, null, 46000, SalaryDayBasis.WORK_DAYS)]);
    const divisor = (iso: string) => salaryDivisorAt(resolver, calendarsOf(), 'u1', day(iso));
    expect(divisor('2026-12-01')).toBe(23);
    // Суббота и воскресенье не начисляются
    expect(divisor('2026-12-05')).toBe(0);
    expect(divisor('2026-12-06')).toBe(0);
    expect(divisor('2026-12-31')).toBe(23);
  });

  it('праздник не начисляется и уменьшает число рабочих дней месяца', () => {
    const resolver = resolverWith([salary('u1', null, null, 46000, SalaryDayBasis.WORK_DAYS)]);
    const calendars = calendarsOf(['2026-12-31']);
    expect(salaryDivisorAt(resolver, calendars, 'u1', day('2026-12-31'))).toBe(0);
    expect(salaryDivisorAt(resolver, calendars, 'u1', day('2026-12-30'))).toBe(22);
  });

  it('способ берётся на дату: до смены — календарные дни, с даты — рабочие дни графика', () => {
    const resolver = resolverWith([
      salary('u1', null, '2026-11-30', 46000),
      salary('u1', '2026-12-01', null, 46000, SalaryDayBasis.WORK_DAYS),
    ]);
    const calendars = calendarsOf();
    expect(salaryDivisorAt(resolver, calendars, 'u1', day('2026-11-30'))).toBe(30);
    expect(salaryDivisorAt(resolver, calendars, 'u1', day('2026-12-01'))).toBe(23);
  });

  it('вне периода оклада делитель календарный', () => {
    const resolver = resolverWith([
      salary('u1', '2026-12-01', null, 46000, SalaryDayBasis.WORK_DAYS),
    ]);
    expect(salaryDivisorAt(resolver, calendarsOf(), 'u1', day('2026-11-30'))).toBe(30);
  });
});

describe('accrueByDays — оклад по рабочим дням графика', () => {
  const accrue = (
    holidays: string[],
    from: string,
    to: string,
    today: string,
    salaries: ReturnType<typeof salary>[] = [
      salary('u1', null, null, 46000, SalaryDayBasis.WORK_DAYS),
    ],
  ) => {
    const resolver = resolverWith(salaries);
    const calendars = calendarsOf(holidays);
    return accrueByDays({
      from: day(from),
      to: day(to),
      todayUtc: startOfDay(today),
      monthlyAt: (d) => resolver.salaryAt('u1', d),
      divisorAt: (d) => salaryDivisorAt(resolver, calendars, 'u1', d),
    });
  };

  it('за полный месяц — весь оклад, начислен только за рабочие дни', () => {
    const { parts, amount } = accrue([], '2026-12-01', '2026-12-31', '2027-01-05');
    expect(amount).toBeCloseTo(46000, 6);
    // Выходные внутри месяца не разрывают часть
    expect(parts).toEqual([
      {
        dateFrom: '2026-12-01',
        dateTo: '2026-12-31',
        monthlyAmount: 46000,
        divisor: 23,
        days: 23,
        amount: 46000,
      },
    ]);
  });

  it('по сегодняшний день: начислены прошедшие рабочие дни, будущие — нет', () => {
    const { parts, amount } = accrue([], '2026-12-01', '2026-12-31', '2026-12-15');
    // 11 рабочих дней из 23: 46000 / 23 × 11
    expect(amount).toBeCloseTo(22000, 6);
    expect(parts).toEqual([
      {
        dateFrom: '2026-12-01',
        dateTo: '2026-12-15',
        monthlyAmount: 46000,
        divisor: 23,
        days: 11,
        amount: 22000,
      },
    ]);
  });

  it('месяц с праздником: праздничный день не начисляется, оклад за месяц — целиком', () => {
    const { parts, amount } = accrue(['2026-12-31'], '2026-12-01', '2026-12-31', '2027-01-05');
    expect(amount).toBeCloseTo(46000, 6);
    expect(parts).toEqual([
      {
        dateFrom: '2026-12-01',
        dateTo: '2026-12-30',
        monthlyAmount: 46000,
        divisor: 22,
        days: 22,
        amount: 46000,
      },
    ]);
  });

  it('месяц без рабочих дней — начисления нет и нет деления на ноль', () => {
    // Февраль 2027 целиком объявлен праздниками
    const february = Array.from({ length: 28 }, (_, index) =>
      new Date(Date.UTC(2027, 1, index + 1)).toISOString().slice(0, 10),
    );
    expect(accrue(february, '2027-02-01', '2027-02-28', '2027-03-05')).toEqual({
      parts: [],
      amount: 0,
    });
  });

  it('смена способа с даты: ноябрь по календарным дням, декабрь — по рабочим дням графика', () => {
    const { parts, amount } = accrue([], '2026-11-20', '2026-12-10', '2027-01-05', [
      salary('u1', null, '2026-11-30', 46000),
      salary('u1', '2026-12-01', null, 46000, SalaryDayBasis.WORK_DAYS),
    ]);
    // 20–30 ноября: 11 календарных дней из 30; 1–10 декабря: 8 рабочих дней из 23
    expect(parts).toEqual([
      {
        dateFrom: '2026-11-20',
        dateTo: '2026-11-30',
        monthlyAmount: 46000,
        divisor: 30,
        days: 11,
        amount: 16866.67,
      },
      {
        dateFrom: '2026-12-01',
        dateTo: '2026-12-10',
        monthlyAmount: 46000,
        divisor: 23,
        days: 8,
        amount: 16000,
      },
    ]);
    expect(amount).toBeCloseTo((46000 / 30) * 11 + (46000 / 23) * 8, 6);
  });
});

describe('SalaryRateResolver — способ деления оклада на дату', () => {
  it('способ периода действует на его даты; вне периода оклада — календарные дни', () => {
    const resolver = resolverWith([
      salary('u1', null, '2026-11-30', 46000),
      salary('u1', '2026-12-01', null, 46000, SalaryDayBasis.WORK_DAYS),
    ]);
    expect(resolver.salaryDayBasisAt('u1', day('2026-11-30'))).toBe(SalaryDayBasis.CALENDAR_DAYS);
    expect(resolver.salaryDayBasisAt('u1', day('2026-12-01'))).toBe(SalaryDayBasis.WORK_DAYS);
    // Период без начала действует на любые прошлые даты
    expect(resolver.salaryDayBasisAt('u1', day('2026-06-01'))).toBe(SalaryDayBasis.CALENDAR_DAYS);
    expect(resolver.salaryDayBasisAt('nobody', day('2026-12-01'))).toBe(
      SalaryDayBasis.CALENDAR_DAYS,
    );
  });

  it('графики за период нужны, только если оклад по рабочим дням задевает период', () => {
    const resolver = resolverWith([
      salary('u1', null, null, 46000),
      salary('u2', '2027-01-01', null, 30000, SalaryDayBasis.WORK_DAYS),
    ]);
    expect(resolver.hasWorkDaysBasisIn(day('2026-12-01'), day('2026-12-31'))).toBe(false);
    expect(resolver.hasWorkDaysBasisIn(day('2026-12-20'), day('2027-01-10'))).toBe(true);
    expect(
      resolverWith([salary('u1', null, null, 46000)]).hasWorkDaysBasisIn(
        day('2026-12-01'),
        day('2026-12-31'),
      ),
    ).toBe(false);
  });
});
