import { accrueByDays } from './salary-daily-accrual.helper';
import { SalaryRateResolver } from './salary-rate-resolver';
import { calculateTransportAllowances } from './salary-transport-allowances.helper';

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
/** Начало дня по UTC — как todayUtc в расчёте з/п. */
const startOfDay = (iso: string) => day(iso).getTime();

/** Период доплаты сотрудника с ФИО (в БД — строка salary_employee_transports). */
const transport = (
  userId: string,
  dateFrom: string | null,
  dateTo: string | null,
  monthlyAmount: number,
) => ({
  id: `t-${userId}-${dateFrom ?? 'start'}`,
  userId,
  dateFrom: dateFrom ? day(dateFrom) : null,
  dateTo: dateTo ? day(dateTo) : null,
  monthlyAmount,
  user: { id: userId, firstName: 'Имя', lastName: `Фамилия-${userId}` },
});

function allowances(
  transports: ReturnType<typeof transport>[],
  from: string,
  to: string,
  today: string,
) {
  const resolver = new SalaryRateResolver({
    params: [],
    rates: [],
    rules: [],
    salaries: [],
    transports,
    plans: [],
    assignments: [],
  } as unknown as ConstructorParameters<typeof SalaryRateResolver>[0]);
  return calculateTransportAllowances({
    resolver,
    from: day(from),
    to: day(to),
    todayUtc: startOfDay(today),
  });
}

describe('accrueByDays — месячная сумма по дням', () => {
  it('за полный месяц начисляет всю месячную сумму', () => {
    const { parts, amount } = accrueByDays({
      from: day('2026-12-01'),
      to: day('2026-12-31'),
      todayUtc: startOfDay('2027-01-05'),
      monthlyAt: () => 10000,
    });
    expect(amount).toBeCloseTo(10000, 6);
    // Сумма части округляется один раз — равна итогу за месяц
    expect(parts).toEqual([
      {
        dateFrom: '2026-12-01',
        dateTo: '2026-12-31',
        monthlyAmount: 10000,
        divisor: 31,
        days: 31,
        amount: 10000,
      },
    ]);
  });

  it('при смене суммы внутри периода дни считаются по своей сумме', () => {
    // 1–14 декабря (14 дней) — по 6 200, с 15 декабря (17 дней) — по 8 000
    const { parts, amount } = accrueByDays({
      from: day('2026-12-01'),
      to: day('2026-12-31'),
      todayUtc: startOfDay('2027-01-05'),
      monthlyAt: (d) => (d < day('2026-12-15') ? 6200 : 8000),
    });
    expect(parts.map((p) => [p.dateFrom, p.dateTo, p.monthlyAmount, p.days])).toEqual([
      ['2026-12-01', '2026-12-14', 6200, 14],
      ['2026-12-15', '2026-12-31', 8000, 17],
    ]);
    expect(amount).toBeCloseTo((6200 * 14 + 8000 * 17) / 31, 6);
    // Суммы частей — каждая по своей дневной доле, и вместе дают итог
    expect(parts.map((p) => p.amount)).toEqual([2800, 4387.1]);
    expect(Math.round(amount * 100) / 100).toBe(7187.1);
  });

  it('будущие дни не начисляются', () => {
    const { parts, amount } = accrueByDays({
      from: day('2026-12-01'),
      to: day('2026-12-31'),
      todayUtc: startOfDay('2026-12-16'),
      monthlyAt: () => 3100,
    });
    // 16 дней из 31: 3100 / 31 × 16
    expect(parts).toEqual([
      {
        dateFrom: '2026-12-01',
        dateTo: '2026-12-16',
        monthlyAmount: 3100,
        divisor: 31,
        days: 16,
        amount: 1600,
      },
    ]);
    expect(amount).toBeCloseTo(1600, 6);
  });

  it('каждый месяц считает по своему числу дней, дни без суммы пропускаются', () => {
    // 20–30 ноября (11 дней из 30) и 4–10 декабря (7 дней из 31); 1–3 декабря суммы нет
    const { parts, amount } = accrueByDays({
      from: day('2026-11-20'),
      to: day('2026-12-10'),
      todayUtc: startOfDay('2027-01-05'),
      monthlyAt: (d) => (d >= day('2026-12-01') && d < day('2026-12-04') ? 0 : 6000),
    });
    expect(parts.map((p) => [p.dateFrom, p.dateTo, p.days])).toEqual([
      ['2026-11-20', '2026-11-30', 11],
      ['2026-12-04', '2026-12-10', 7],
    ]);
    expect(amount).toBeCloseTo((6000 / 30) * 11 + (6000 / 31) * 7, 6);
    // Часть одного месяца не переходит в другой: у каждого месяца свой N
    expect(parts.map((p) => p.amount)).toEqual([2200, 1354.84]);
  });

  it('дни с одной суммой по обе стороны промежутка без суммы — отдельные части', () => {
    const { parts, amount } = accrueByDays({
      from: day('2026-11-01'),
      to: day('2026-11-30'),
      todayUtc: startOfDay('2026-12-05'),
      monthlyAt: (d) => (d >= day('2026-11-11') && d <= day('2026-11-20') ? 0 : 9000),
    });
    expect(parts.map((p) => [p.dateFrom, p.dateTo, p.days])).toEqual([
      ['2026-11-01', '2026-11-10', 10],
      ['2026-11-21', '2026-11-30', 10],
    ]);
    expect(amount).toBeCloseTo((9000 / 30) * 20, 6);
  });

  it('без суммы в периоде начисления нет', () => {
    expect(
      accrueByDays({
        from: day('2026-11-01'),
        to: day('2026-11-30'),
        todayUtc: startOfDay('2026-12-05'),
        monthlyAt: () => 0,
      }),
    ).toEqual({ parts: [], amount: 0 });
  });
});

describe('calculateTransportAllowances — доплата «транспортные»', () => {
  it('за полный месяц каждому сотруднику — его месячная сумма', () => {
    const { transportAllowances, transportAllowancesTotal } = allowances(
      [transport('u1', null, null, 5000), transport('u2', null, null, 12500.5)],
      '2026-11-01',
      '2026-11-30',
      '2026-12-15',
    );
    expect(
      transportAllowances.map((t) => [t.userId, t.userName, t.monthlyAmount, t.days, t.amount]),
    ).toEqual([
      ['u1', 'Фамилия-u1 Имя', 5000, 30, 5000],
      ['u2', 'Фамилия-u2 Имя', 12500.5, 30, 12500.5],
    ]);
    expect(transportAllowancesTotal).toBe(17500.5);
  });

  it('доплата с середины месяца начисляется за оставшиеся дни', () => {
    const [{ monthlyAmount, days, parts, amount }] = allowances(
      [transport('u1', '2026-12-16', null, 6200)],
      '2026-12-01',
      '2026-12-31',
      '2027-01-10',
    ).transportAllowances;
    // 16 дней из 31: 6200 / 31 × 16
    expect({ monthlyAmount, days, amount }).toEqual({
      monthlyAmount: 6200,
      days: 16,
      amount: 3200,
    });
    expect(parts).toEqual([
      {
        dateFrom: '2026-12-16',
        dateTo: '2026-12-31',
        monthlyAmount: 6200,
        divisor: 31,
        days: 16,
        amount: 3200,
      },
    ]);
  });

  it('новая сумма действует с даты: прошлый месяц остаётся по прежней', () => {
    const rows = [
      transport('u1', null, '2026-11-30', 5000),
      transport('u1', '2026-12-01', null, 8000),
    ];
    expect(
      allowances(rows, '2026-11-01', '2026-11-30', '2026-12-15').transportAllowances[0],
    ).toMatchObject({ monthlyAmount: 5000, days: 30, amount: 5000 });
    // Текущий месяц — по сегодняшний день: 15 дней из 31 по 8 000
    expect(
      allowances(rows, '2026-12-01', '2026-12-31', '2026-12-15').transportAllowances[0],
    ).toMatchObject({ monthlyAmount: 8000, days: 15, amount: 3870.97 });
    // Смена суммы внутри периода — две части
    expect(
      allowances(rows, '2026-11-20', '2026-12-10', '2027-01-10').transportAllowances[0],
    ).toMatchObject({
      monthlyAmount: 8000,
      days: 21,
      // 11 дней из 30 по 5 000 + 10 дней из 31 по 8 000
      amount: 4413.98,
      parts: [
        { dateFrom: '2026-11-20', dateTo: '2026-11-30', monthlyAmount: 5000, days: 11 },
        { dateFrom: '2026-12-01', dateTo: '2026-12-10', monthlyAmount: 8000, days: 10 },
      ],
    });
  });

  it('вне периода доплаты начисления нет', () => {
    const { transportAllowances, transportAllowancesTotal } = allowances(
      [
        transport('u1', null, '2026-10-31', 5000),
        transport('u2', '2026-12-05', '2026-12-20', 3100),
      ],
      '2026-11-01',
      '2026-11-30',
      '2026-12-15',
    );
    expect(
      transportAllowances.map((t) => [t.userId, t.monthlyAmount, t.days, t.parts, t.amount]),
    ).toEqual([
      ['u1', 0, 0, [], 0],
      ['u2', 0, 0, [], 0],
    ]);
    expect(transportAllowancesTotal).toBe(0);
  });
});
