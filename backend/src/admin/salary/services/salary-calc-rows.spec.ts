import { SalaryRole } from '@prisma/client';

import {
  buildSalaryCalcRows,
  splitFundByShares,
  type FundShare,
  type SalaryCalcContract,
} from './salary-calc-rows';
import { SalaryRateResolver } from './salary-rate-resolver';

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

const rates = (
  dateFrom: string | null,
  dateTo: string | null,
  values: Partial<Record<string, number>> = {},
) => ({
  id: `r-${dateFrom ?? 'start'}`,
  categoryId: 'cat1',
  dateFrom: dateFrom ? day(dateFrom) : null,
  dateTo: dateTo ? day(dateTo) : null,
  vsPercent: 1.5,
  splitSign: 0.7,
  splitClose: 0.3,
  managerPercent: 3,
  surveyorPercent: 3,
  brigadierPercent: 0,
  minPrepaidPercent: 0,
  ...values,
});

const params = (dateFrom: string | null, dateTo: string | null, taxPercent = 8) => ({
  id: `p-${dateFrom ?? 'start'}`,
  dateFrom: dateFrom ? day(dateFrom) : null,
  dateTo: dateTo ? day(dateTo) : null,
  taxPercent,
  workModeEnforced: false,
  workModePenaltyRub: 50,
  autoCloseEnforced: false,
  autoClosePenaltyRub: 50,
  cashQrBonusEnforced: true,
  cashQrBonusPercent: 0.5,
  truancyEnforced: false,
  salesBonusFirstPlace: 0,
  salesBonusSecondPlace: 0,
  salesBonusThirdPlace: 0,
  salesBonusMinSales: 0,
});

const rule = (dateFrom: string | null, dateTo: string | null, percent: number) => ({
  id: `rule-${dateFrom ?? 'start'}`,
  categoryId: 'cat1',
  officeId: 'office1',
  role: SalaryRole.MANAGER,
  percent,
  dateFrom: dateFrom ? day(dateFrom) : null,
  dateTo: dateTo ? day(dateTo) : null,
  isActive: true,
});

/** Период назначения получателя фонда: ведущий направления / ведущий по «Материалам» / бригадир. */
const assignment = (
  kind: 'LEAD' | 'MATERIALS_LEAD' | 'BRIGADIER',
  userId: string | null,
  dateFrom: string | null = null,
  dateTo: string | null = null,
  categoryId: string | null = kind === 'LEAD' ? 'cat1' : null,
) => ({
  id: `a-${kind}-${userId ?? 'none'}-${dateFrom ?? 'start'}`,
  kind,
  categoryId,
  userId,
  dateFrom: dateFrom ? day(dateFrom) : null,
  dateTo: dateTo ? day(dateTo) : null,
  user: userId ? { id: userId, firstName: `Имя-${userId}`, lastName: `Фамилия-${userId}` } : null,
});

function resolver(data: {
  rates?: ReturnType<typeof rates>[];
  params?: ReturnType<typeof params>[];
  rules?: ReturnType<typeof rule>[];
  assignments?: ReturnType<typeof assignment>[];
}) {
  return new SalaryRateResolver({
    params: data.params ?? [params(null, null)],
    rates: data.rates ?? [rates(null, null)],
    rules: data.rules ?? [],
    salaries: [],
    transports: [],
    plans: [],
    assignments: data.assignments ?? [],
  } as unknown as ConstructorParameters<typeof SalaryRateResolver>[0]);
}

/** Договор расчёта с полями-числами вместо Decimal (приводится целиком). */
function contract(fields: Record<string, unknown> = {}): SalaryCalcContract {
  return {
    id: 'c1',
    officeId: 'office1',
    categoryId: 'cat1',
    number: '77/1',
    signedAt: day('2026-11-10'),
    closedAt: day('2026-11-20'),
    prepaidReachedAt: null,
    customerName: null,
    managerId: 'u1',
    managerName: 'Менеджеров Менеджер',
    surveyorId: 'u2',
    surveyorName: 'Замерщиков Замерщик',
    managerHandled: true,
    surveyorHandled: true,
    managerPercentOverride: null,
    surveyorPercentOverride: null,
    vsPercentOverride: null,
    brigadierPercentOverride: null,
    baseAmount: 100000,
    sourcePackageId: null,
    source: null,
    note: null,
    createdAt: day('2026-11-10'),
    updatedAt: day('2026-11-10'),
    office: { id: 'office1', name: 'Офис 1' },
    category: {
      id: 'cat1',
      code: 'WINDOWS',
      name: 'Окна',
      isActive: true,
      sortOrder: 1,
      createdAt: day('2026-01-01'),
      updatedAt: day('2026-01-01'),
    },
    manager: null,
    surveyor: null,
    extraBills: [],
    ...fields,
  } as unknown as SalaryCalcContract;
}

/** Доп. соглашение: сумма изменения договора (отрицательная — возврат). */
const extraBill = (id: string, amount: number, date: string) => ({
  id,
  contractId: 'c1',
  amount,
  date: day(date),
  note: null,
  createdAt: day(date),
});

const period = { from: day('2026-11-01'), to: day('2026-11-30') };

function rows(
  contracts: SalaryCalcContract[],
  data: Parameters<typeof resolver>[0] = {},
  range = period,
) {
  return buildSalaryCalcRows({
    contracts,
    resolver: resolver(data),
    from: range.from,
    to: range.to,
    prepaidByPackage: new Map(),
    paidByPackage: new Map(),
  });
}

describe('buildSalaryCalcRows — ставки на дату события', () => {
  it('при одинаковых ставках считает по прежним формулам', () => {
    const [row] = rows([contract()]);
    // 100 000 × 3% × (0.7 + 0.3) = 3 000; замерщик и ВС — пропорционально своей ставке
    expect(row).toMatchObject({
      managerAmount: 3000,
      surveyorAmount: 3000,
      vsAmount: 1500,
      brigadierAmount: 0,
      netFactor: 0.92,
      surveyorAmountNet: 2760,
      vsAmountNet: 1380,
      ratesChanged: false,
    });
    expect(row.rateParts.map((p) => [p.kind, p.date, p.amount])).toEqual([
      ['sign', '2026-11-10', 2100],
      ['close', '2026-11-20', 900],
    ]);
  });

  it('берёт ставку каждой части на дату события, когда ставка изменилась внутри периода', () => {
    const [row] = rows(
      [contract({ signedAt: day('2026-12-20'), closedAt: day('2027-01-20') })],
      {
        rates: [
          rates(null, '2026-12-31'),
          rates('2027-01-01', null, { managerPercent: 4, vsPercent: 2 }),
        ],
      },
      { from: day('2026-12-01'), to: day('2027-01-31') },
    );

    // заключение 20.12 по 3% (× 0.7), закрытие 20.01 по 4% (× 0.3)
    expect(row.parts).toEqual({ sign: 2100, close: 1200, extra: 0 });
    expect(row.managerAmount).toBe(3300);
    // ВС: 2100 × (1 / 0.03) × 1.5% = 1050 и 1200 × (1 / 0.04) × 2% = 600
    expect(row.vsAmount).toBe(1650);
    expect(row.ratesChanged).toBe(true);
    expect(row.rateParts.map((p) => [p.date, p.percents.manager, p.percents.vs])).toEqual([
      ['2026-12-20', 3, 1.5],
      ['2027-01-20', 4, 2],
    ]);
    // Для отображения — ставка на дату начала расчёта по договору
    expect(row.percents).toEqual({ manager: 3, surveyor: 3, vs: 1.5, brigadier: 0 });
  });

  it('прошлый месяц считается по ставкам того времени, даже если ставка уже изменилась', () => {
    const december = rows([contract()], {
      rates: [
        rates(null, '2026-11-30'),
        rates('2026-12-01', null, { managerPercent: 5, vsPercent: 3 }),
      ],
    });
    expect(december[0]).toMatchObject({ managerAmount: 3000, vsAmount: 1500, ratesChanged: false });
  });

  it('правило офиса действует только на свой период', () => {
    const [row] = rows([contract({ signedAt: day('2026-11-05'), closedAt: day('2026-11-25') })], {
      rules: [rule('2026-11-15', null, 5)],
    });
    // заключение 05.11 — ставка направления 3%, закрытие 25.11 — правило офиса 5%
    expect(row.parts).toEqual({ sign: 2100, close: 1500, extra: 0 });
    expect(row.rateParts.map((p) => p.percents.manager)).toEqual([3, 5]);
  });

  it('переопределение договора важнее правила и ставки направления', () => {
    const [row] = rows([contract({ managerPercentOverride: 7 })], {
      rules: [rule(null, null, 5)],
    });
    expect(row.percents.manager).toBe(7);
    expect(row.managerAmount).toBe(7000);
  });

  it('налог берётся на дату каждой части', () => {
    const [row] = rows([contract({ signedAt: day('2026-11-10'), closedAt: day('2026-11-25') })], {
      params: [params(null, '2026-11-14', 8), params('2026-11-15', null, 10)],
    });
    // фонды по каждой части со своим налогом: 2100 × 0.92 + 900 × 0.90 для замерщика
    expect(row.surveyorAmount).toBe(3000);
    expect(row.surveyorAmountNet).toBe(2742);
    expect(row.vsAmountNet).toBe(1371);
    // средневзвешенный множитель: (2100 × 0.92 + 900 × 0.90) / 3000
    expect(row.netFactor).toBe(0.914);
    expect(row.ratesChanged).toBe(true);
  });

  it('доп. соглашение — по ставке на свою дату', () => {
    const [row] = rows(
      [
        contract({
          signedAt: day('2026-10-10'),
          closedAt: null,
          extraBills: [
            {
              id: 'b1',
              contractId: 'c1',
              amount: 10000,
              date: day('2026-11-05'),
              note: null,
              createdAt: day('2026-11-05'),
            },
            {
              id: 'b2',
              contractId: 'c1',
              amount: 10000,
              date: day('2026-11-25'),
              note: null,
              createdAt: day('2026-11-25'),
            },
          ] as unknown as SalaryCalcContract['extraBills'],
        }),
      ],
      { rates: [rates(null, '2026-11-14'), rates('2026-11-15', null, { managerPercent: 4 })] },
    );
    expect(row.parts).toEqual({ sign: 0, close: 0, extra: 700 });
    expect(row.extraBills.map((b) => b.percent)).toEqual([3, 4]);
  });

  it('без событий в периоде — нули', () => {
    const [row] = rows([contract({ signedAt: day('2026-09-10'), closedAt: day('2026-09-20') })]);
    expect(row).toMatchObject({
      managerAmount: 0,
      surveyorAmount: 0,
      vsAmount: 0,
      surveyorAmountNet: 0,
      vsAmountNet: 0,
      rateParts: [],
    });
  });
});

describe('buildSalaryCalcRows — получатели фондов на дату события', () => {
  // Фикстура: заключение 10.11 (доля менеджера 2100), закрытие 20.11 (900); фонд ВС 1500 / 1380
  it('один ведущий на все события получает весь фонд ВС — как раньше', () => {
    const [row] = rows([contract()], { assignments: [assignment('LEAD', 'lead1')] });
    expect(row.vsAmount).toBe(1500);
    expect(row.vsAmountNet).toBe(1380);
    expect(row.vsParts).toEqual([
      { userId: 'lead1', userName: 'Фамилия-lead1 Имя-lead1', amount: 1500, amountNet: 1380 },
    ]);
    expect(row.rateParts.map((p) => p.lead.userId)).toEqual(['lead1', 'lead1']);
  });

  it('смена ведущего между заключением и закрытием делит фонд ВС по датам событий', () => {
    const [row] = rows([contract()], {
      assignments: [
        assignment('LEAD', 'lead1', null, '2026-11-14'),
        assignment('LEAD', 'lead2', '2026-11-15'),
      ],
    });
    // Итоги строки не меняются
    expect(row.vsAmount).toBe(1500);
    expect(row.vsAmountNet).toBe(1380);
    // Заключение (10.11) — прежнему ведущему, закрытие (20.11) — новому
    expect(row.vsParts).toEqual([
      { userId: 'lead1', userName: 'Фамилия-lead1 Имя-lead1', amount: 1050, amountNet: 966 },
      { userId: 'lead2', userName: 'Фамилия-lead2 Имя-lead2', amount: 450, amountNet: 414 },
    ]);
    expect(row.rateParts.map((p) => [p.kind, p.lead.userId, p.vsAmount, p.vsAmountNet])).toEqual([
      ['sign', 'lead1', 1050, 966],
      ['close', 'lead2', 450, 414],
    ]);
  });

  it('сумма долей по событиям равна итогу строки до копейки (дробные остатки)', () => {
    // Три события с весами 1/3: 1000 не делится на три ровно — метод наибольшего остатка
    const [row] = rows(
      [
        contract({
          baseAmount: 100000,
          extraBills: [
            extraBill('b1', 100000 / 3, '2026-11-25'),
          ] as unknown as SalaryCalcContract['extraBills'],
        }),
      ],
      {
        rates: [
          rates(null, null, { vsPercent: 3, splitSign: 0.5, splitClose: 0.5, surveyorPercent: 0 }),
        ],
      },
    );
    const sum = (key: 'vsAmount' | 'vsAmountNet') =>
      Math.round(row.rateParts.reduce((s, p) => s + p[key], 0) * 100) / 100;
    expect(sum('vsAmount')).toBe(row.vsAmount);
    expect(sum('vsAmountNet')).toBe(row.vsAmountNet);
  });

  it('ведущий не назначен — фонд ВС считается, но никому не уходит', () => {
    const [row] = rows([contract()]);
    expect(row.vsAmount).toBe(1500);
    expect(row.vsParts).toEqual([]);
    expect(row.rateParts.every((p) => p.lead.userId === null)).toBe(true);
  });

  it('возврат (отрицательное доп. соглашение) уменьшает фонд того, кто вёл на дату возврата', () => {
    // заключение 10.11 — lead1; закрытие 20.11 и возврат 25.11 — lead2
    const [row] = rows([contract({ extraBills: [extraBill('b1', -20000, '2026-11-25')] })], {
      assignments: [
        assignment('LEAD', 'lead1', null, '2026-11-14'),
        assignment('LEAD', 'lead2', '2026-11-15'),
      ],
    });
    // Итоги строки: 1500 − 300 (возврат: −600 × 1 / 3% × 1.5%)
    expect(row).toMatchObject({ vsAmount: 1200, vsAmountNet: 1104 });
    expect(row.vsParts).toEqual([
      { userId: 'lead1', userName: 'Фамилия-lead1 Имя-lead1', amount: 1050, amountNet: 966 },
      { userId: 'lead2', userName: 'Фамилия-lead2 Имя-lead2', amount: 150, amountNet: 138 },
    ]);
    expect(row.rateParts.map((p) => [p.kind, p.lead.userId, p.vsAmount, p.vsAmountNet])).toEqual([
      ['sign', 'lead1', 1050, 966],
      ['close', 'lead2', 450, 414],
      ['extra', 'lead2', -300, -276],
    ]);
  });

  it('возврат считается с налогом своей даты', () => {
    // налог 8% до 14.11, 10% с 15.11: 1050 × 0.92 + 450 × 0.9 − 300 × 0.9
    const [row] = rows([contract({ extraBills: [extraBill('b1', -20000, '2026-11-25')] })], {
      params: [params(null, '2026-11-14', 8), params('2026-11-15', null, 10)],
      assignments: [
        assignment('LEAD', 'lead1', null, '2026-11-14'),
        assignment('LEAD', 'lead2', '2026-11-15'),
      ],
    });
    expect(row).toMatchObject({ vsAmount: 1200, vsAmountNet: 1101, ratesChanged: true });
    expect(row.vsParts.map((p) => [p.userId, p.amount, p.amountNet])).toEqual([
      ['lead1', 1050, 966],
      ['lead2', 150, 135],
    ]);
  });

  it('строка из одних возвратов: отрицательный фонд целиком — ведущему на дату возврата', () => {
    const returned = {
      signedAt: day('2026-10-10'),
      closedAt: day('2026-10-20'),
      extraBills: [extraBill('b1', -20000, '2026-11-25')],
    };
    const [row] = rows([contract(returned)], { assignments: [assignment('LEAD', 'lead1')] });
    expect(row).toMatchObject({ vsAmount: -300, vsAmountNet: -276 });
    expect(row.vsParts).toEqual([
      { userId: 'lead1', userName: 'Фамилия-lead1 Имя-lead1', amount: -300, amountNet: -276 },
    ]);
    // Ведущий не назначен — фонд отрицательный, но в разрез по получателям не попадает
    const [unassigned] = rows([contract(returned)]);
    expect(unassigned.vsAmount).toBe(-300);
    expect(unassigned.vsParts).toEqual([]);
  });

  it('бригадир на дату события: смена внутри периода делит бригадирский фонд', () => {
    const [row] = rows([contract()], {
      rates: [rates(null, null, { brigadierPercent: 3 })],
      assignments: [
        assignment('BRIGADIER', 'brig1', null, '2026-11-14'),
        assignment('BRIGADIER', 'brig2', '2026-11-15'),
      ],
    });
    // Бригадирский фонд: 3000 × (1/0.03) × 0.03 = 3000 / 2760
    expect(row.brigadierAmount).toBe(3000);
    expect(row.brigadierAmountNet).toBe(2760);
    expect(row.brigadierParts).toEqual([
      { userId: 'brig1', userName: 'Фамилия-brig1 Имя-brig1', amount: 2100, amountNet: 1932 },
      { userId: 'brig2', userName: 'Фамилия-brig2 Имя-brig2', amount: 900, amountNet: 828 },
    ]);
  });
});

describe('splitFundByShares — разбиение итога по точным долям', () => {
  const share = (userId: string | null, amount: number, amountNet = amount): FundShare => ({
    userId,
    userName: userId,
    amount,
    amountNet,
  });
  const cents = (values: number[]) => Math.round(values.reduce((s, v) => s + v, 0) * 100) / 100;

  it('сумма частей всегда равна итогу до копейки', () => {
    // 100 / 3 = 33.33(3): floor 33.33 ×3 = 99.99, остаток 0.01 — первой доле (дробные равны)
    const { perShare, byRecipient } = splitFundByShares(100, 92, [
      share('a', 100 / 3, 92 / 3),
      share('b', 100 / 3, 92 / 3),
      share('c', 100 / 3, 92 / 3),
    ]);
    // 92 / 3 = 30.66(6): floor 30.66 ×3 = 91.98, остаток 0.02 — первым двум долям
    expect(perShare.map((p) => [p.amount, p.amountNet])).toEqual([
      [33.34, 30.67],
      [33.33, 30.67],
      [33.33, 30.66],
    ]);
    expect(byRecipient.map((p) => [p.userId, p.amount, p.amountNet])).toEqual([
      ['a', 33.34, 30.67],
      ['b', 33.33, 30.67],
      ['c', 33.33, 30.66],
    ]);
  });

  it('копейки остатка уходят долям с наибольшей дробной частью', () => {
    // доли в сумме 1.001, итог 1.00: floor 0.45 + 0.45 + 0.08 = 0.98, остаток 0.02 —
    // доле с дробной 0.9 (третья), затем 0.6 (первая)
    const { perShare } = splitFundByShares(1, 1, [
      share('a', 0.456),
      share('b', 0.456),
      share('c', 0.089),
    ]);
    expect(perShare.map((p) => p.amount)).toEqual([0.46, 0.45, 0.09]);
  });

  it('остаток больше одной копейки на долю раздаётся по кругу', () => {
    // Итог округлялся иначе, чем слагаемые (дважды): две доли 3149.3464 → floor 3149.34 ×2 =
    // 6298.68 при итоге 6298.71 — остаток 3 копейки: по одной каждой, третья — первой
    const { perShare } = splitFundByShares(6846.42, 6298.71, [
      share('a', 3423.2026, 3149.3464),
      share('b', 3423.2026, 3149.3464),
    ]);
    expect(perShare.map((p) => [p.amount, p.amountNet])).toEqual([
      [3423.21, 3149.36],
      [3423.21, 3149.35],
    ]);
    expect(cents(perShare.map((p) => p.amount))).toBe(6846.42);
    expect(cents(perShare.map((p) => p.amountNet))).toBe(6298.71);
  });

  it('нехватка снимается с наименьшей дробной доли; нулевые доли не уходят в минус', () => {
    // доли в сумме 0.03, итог 0.01: нехватка 2 копеек — с непустых, начиная с последних
    const { perShare } = splitFundByShares(0.01, 0.01, [
      share('a', 0.01),
      share('b', 0),
      share('c', 0.01),
      share('d', 0.01),
    ]);
    expect(perShare.map((p) => p.amount)).toEqual([0.01, 0, 0, 0]);
  });

  it('один получатель на все части получает весь итог', () => {
    const { byRecipient } = splitFundByShares(1500, 1380, [
      share('a', 1050, 966),
      share('a', 450, 414),
    ]);
    expect(byRecipient).toEqual([{ userId: 'a', userName: 'a', amount: 1500, amountNet: 1380 }]);
  });

  it('знаковые доли: возврат уходит с минусом своему получателю', () => {
    const { perShare, byRecipient } = splitFundByShares(-600, -552, [
      share('x', 450, 414),
      share('y', -1050, -966),
    ]);
    expect(perShare).toEqual([
      { amount: 450, amountNet: 414 },
      { amount: -1050, amountNet: -966 },
    ]);
    expect(byRecipient.map((p) => [p.userId, p.amount, p.amountNet])).toEqual([
      ['x', 450, 414],
      ['y', -1050, -966],
    ]);
  });

  it('взаимно погашающиеся доли: копейка итога — доле с наибольшей дробной частью', () => {
    // 1050 − 1049.995 = 0.005 → итог 0.01; floor: 1050.00 и −1050.00 (вниз) = 0.00
    const { perShare } = splitFundByShares(0.01, 0.01, [share('x', 1050), share('y', -1049.995)]);
    expect(perShare.map((p) => p.amount)).toEqual([1050, -1049.99]);
  });

  it('«не назначен» получателем не является — в разрез не попадает', () => {
    const { perShare, byRecipient } = splitFundByShares(1500, 1380, [
      share(null, 450, 414),
      share('a', 1050, 966),
    ]);
    expect(perShare.map((p) => p.amount)).toEqual([450, 1050]);
    expect(byRecipient).toEqual([{ userId: 'a', userName: 'a', amount: 1050, amountNet: 966 }]);
  });

  it('нулевой итог — пустой результат; нулевая доля получает остаток последней', () => {
    expect(splitFundByShares(0, 0, [share('a', 450, 414)]).byRecipient).toEqual([]);
    // Итог 0.02 при долях 0 и 0.014: обе копейки — непустой доле
    const { perShare } = splitFundByShares(0.02, 0.02, [share('a', 0), share('b', 0.014)]);
    expect(perShare).toEqual([
      { amount: 0, amountNet: 0 },
      { amount: 0.02, amountNet: 0.02 },
    ]);
  });
});
