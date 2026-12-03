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
            {
              id: 'b1',
              amount: 100000 / 3,
              date: day('2026-11-25'),
              note: null,
              createdAt: day('2026-11-25'),
            },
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

describe('splitFundByShares — разбиение итога по весам', () => {
  const share = (userId: string, weight: number): FundShare => ({
    recipient: { userId, userName: userId },
    weight,
  });

  it('сумма частей всегда равна итогу до копейки', () => {
    const { perShare, byRecipient } = splitFundByShares(100, 92, [
      share('a', 1),
      share('b', 1),
      share('c', 1),
    ]);
    expect(perShare.reduce((s, p) => s + p.amount, 0)).toBe(100);
    expect(perShare.reduce((s, p) => s + p.amountNet, 0)).toBe(92);
    expect(byRecipient.reduce((s, p) => s + p.amount, 0)).toBe(100);
  });

  it('копейки остатка уходят событиям с наибольшей дробной частью', () => {
    // 1.00 / 3 = 0.333.. → floor 0.33 ×3 = 0.99, остаток 0.01 → первому (равные дробные)
    const { perShare } = splitFundByShares(1, 1, [share('a', 1), share('b', 1), share('c', 1)]);
    expect(perShare.map((p) => p.amount)).toEqual([0.34, 0.33, 0.33]);
    expect(perShare.map((p) => p.amountNet)).toEqual([0.34, 0.33, 0.33]);
  });

  it('один получатель на все события получает весь итог', () => {
    const { byRecipient } = splitFundByShares(1500, 1380, [share('a', 0.7), share('a', 0.3)]);
    expect(byRecipient).toEqual([{ userId: 'a', userName: 'a', amount: 1500, amountNet: 1380 }]);
  });

  it('нулевые веса или итог — пустой результат', () => {
    expect(splitFundByShares(0, 0, [share('a', 1)]).byRecipient).toEqual([]);
    expect(splitFundByShares(100, 92, [share('a', 0)]).byRecipient).toEqual([]);
  });
});
