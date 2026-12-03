import { netTotalOf } from './salary-calc-aggregates';
import {
  buildSalaryCalcRows,
  type SalaryCalcContract,
  type SalaryCalcRow,
} from './salary-calc-rows';
import { buildBrigadierSummary, buildVsByCategory } from './salary-fund-recipients';
import { SalaryRateResolver } from './salary-rate-resolver';

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const round2 = (value: number) => Math.round(value * 100) / 100;

const categories = [
  { id: 'cat1', code: 'WINDOWS', name: 'Окна' },
  { id: 'cat2', code: 'DOORS', name: 'Двери' },
  { id: 'cat3', code: 'CEILING', name: 'Потолки' },
];

/** Ставка направления: менеджер 3% (0.7 при заключении / 0.3 при закрытии), ВС и бригадир — 3% от неё. */
const rates = (categoryId: string) => ({
  id: `r-${categoryId}`,
  categoryId,
  dateFrom: null,
  dateTo: null,
  vsPercent: 1.5,
  splitSign: 0.7,
  splitClose: 0.3,
  managerPercent: 3,
  surveyorPercent: 0,
  brigadierPercent: 3,
  minPrepaidPercent: 0,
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

/** Период назначения получателя фонда: ведущий направления / бригадир. */
const assignment = (
  kind: 'LEAD' | 'BRIGADIER',
  userId: string,
  dateFrom: string | null = null,
  dateTo: string | null = null,
  categoryId: string | null = kind === 'LEAD' ? 'cat1' : null,
) => ({
  id: `a-${kind}-${categoryId ?? 'all'}-${userId}-${dateFrom ?? 'start'}`,
  kind,
  categoryId,
  userId,
  dateFrom: dateFrom ? day(dateFrom) : null,
  dateTo: dateTo ? day(dateTo) : null,
  user: { id: userId, firstName: `Имя-${userId}`, lastName: `Фамилия-${userId}` },
});

/** Доп. соглашение: сумма изменения договора (отрицательная — возврат). */
const extraBill = (id: string, amount: number, date: string) => ({
  id,
  contractId: 'c1',
  amount,
  date: day(date),
  note: null,
  createdAt: day(date),
});

function contract(id: string, categoryId: string, fields: Record<string, unknown> = {}) {
  const category = categories.find((c) => c.id === categoryId);
  if (!category) throw new Error(`Нет направления ${categoryId}`);
  return {
    id,
    officeId: 'office1',
    categoryId,
    number: id,
    signedAt: day('2026-11-10'),
    closedAt: day('2026-11-20'),
    prepaidReachedAt: null,
    customerName: null,
    managerId: 'u1',
    managerName: 'Менеджеров Менеджер',
    surveyorId: null,
    surveyorName: null,
    managerHandled: true,
    surveyorHandled: false,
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
      ...category,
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

/** Договоры периода (ноябрь 2026): два договора «Окна» без возвратов, «Окна» с возвратом 18.11
 *  и «Двери» с одним возвратом 25.11 (заключён и закрыт в прошлом периоде). */
const contracts = (): SalaryCalcContract[] => [
  contract('w1', 'cat1'),
  contract('w2', 'cat1', {
    baseAmount: 200000,
    signedAt: day('2026-11-05'),
    closedAt: day('2026-11-25'),
  }),
  contract('w3', 'cat1', {
    closedAt: day('2026-11-12'),
    extraBills: [extraBill('b3', -20000, '2026-11-18')],
  }),
  contract('d1', 'cat2', {
    signedAt: day('2026-10-10'),
    closedAt: day('2026-10-20'),
    extraBills: [extraBill('b1', -20000, '2026-11-25')],
  }),
];

const period = { from: day('2026-11-01'), to: day('2026-11-30') };

/** Расчёт периода: строки и фонды по получателям на одних назначениях. */
function calc(
  data: {
    assignments?: ReturnType<typeof assignment>[];
    params?: ReturnType<typeof params>[];
    contracts?: SalaryCalcContract[];
  } = {},
) {
  const resolver = new SalaryRateResolver({
    params: data.params ?? [params(null, null)],
    rates: categories.map((c) => rates(c.id)),
    rules: [],
    salaries: [],
    transports: [],
    plans: [],
    assignments: data.assignments ?? [],
  } as unknown as ConstructorParameters<typeof SalaryRateResolver>[0]);
  const rows: SalaryCalcRow[] = buildSalaryCalcRows({
    contracts: data.contracts ?? contracts(),
    resolver,
    from: period.from,
    to: period.to,
    prepaidByPackage: new Map(),
    paidByPackage: new Map(),
  });
  const netTotal = netTotalOf(rows);
  return {
    rows,
    vsByCategory: buildVsByCategory({ rows, categories, resolver, netTotal, to: period.to }),
    brigadier: buildBrigadierSummary({ rows, resolver, netTotal, to: period.to }),
  };
}

type Calc = ReturnType<typeof calc>;
const categoryOf = (vs: Calc['vsByCategory'], code: string) =>
  vs.find((v) => v.categoryCode === code)!;

/** Ожидаемая доля получателя: «к выплате» — за вычетом налога 8%. */
const part = (userId: string, amount: number) => ({
  userId,
  userName: `Фамилия-${userId} Имя-${userId}`,
  amount,
  amountNet: round2(amount * 0.92),
});

describe('buildVsByCategory — фонд ВС направлений по получателям', () => {
  it('один ведущий на весь период — весь фонд направления у него', () => {
    const { vsByCategory } = calc({
      assignments: [assignment('LEAD', 'lead1'), assignment('LEAD', 'lead1', null, null, 'cat2')],
    });
    // w1 1500 + w2 3000 + w3 (1050 + 450 − 300)
    expect(categoryOf(vsByCategory, 'WINDOWS')).toEqual({
      categoryId: 'cat1',
      categoryCode: 'WINDOWS',
      categoryName: 'Окна',
      vsPercent: 1.5,
      gross: 5700,
      net: 5244,
      userId: 'lead1',
      userName: 'Фамилия-lead1 Имя-lead1',
      leads: [part('lead1', 5700)],
    });
    // Направление из одних возвратов: отрицательный фонд — ведущему на дату возврата
    expect(categoryOf(vsByCategory, 'DOORS')).toMatchObject({
      gross: -300,
      net: -276,
      leads: [part('lead1', -300)],
    });
  });

  it('смена ведущего внутри периода делит фонд по датам событий; сумма долей — итог направления', () => {
    const { vsByCategory } = calc({
      assignments: [
        assignment('LEAD', 'lead1', null, '2026-11-14', 'cat1'),
        assignment('LEAD', 'lead2', '2026-11-15', null, 'cat1'),
        assignment('LEAD', 'lead2', null, null, 'cat2'),
      ],
    });
    const windows = categoryOf(vsByCategory, 'WINDOWS');
    // Прежнему — события до 14.11 (1050 + 2100 + 1050 + 450), новому — закрытия после и возврат (450 + 900 − 300)
    expect(windows.leads).toEqual([part('lead1', 4650), part('lead2', 1050)]);
    expect(windows).toMatchObject({ gross: 5700, net: 5244 });
    // Ведущий для справки — на конец периода
    expect(windows).toMatchObject({ userId: 'lead2', userName: 'Фамилия-lead2 Имя-lead2' });
    // Возврат «Дверей» 25.11 — новому ведущему, с минусом
    expect(categoryOf(vsByCategory, 'DOORS').leads).toEqual([part('lead2', -300)]);
  });

  it('при смене налога внутри периода доли «к выплате» — с налогом даты события', () => {
    const { vsByCategory } = calc({
      params: [params(null, '2026-11-14', 8), params('2026-11-15', null, 10)],
      assignments: [
        assignment('LEAD', 'lead1', null, '2026-11-14', 'cat1'),
        assignment('LEAD', 'lead2', '2026-11-15', null, 'cat1'),
        assignment('LEAD', 'lead2', null, null, 'cat2'),
      ],
    });
    const windows = categoryOf(vsByCategory, 'WINDOWS');
    // Прежнему — всё по 8%: 4650 × 0.92 = 4278; новому — по 10%: 1050 × 0.9 = 945; итог — сумма
    expect(windows.leads.map((lead) => [lead.userId, lead.amount, lead.amountNet])).toEqual([
      ['lead1', 4650, 4278],
      ['lead2', 1050, 945],
    ]);
    expect(windows.net).toBe(5223);
    expect(categoryOf(vsByCategory, 'DOORS').leads).toEqual([
      { userId: 'lead2', userName: 'Фамилия-lead2 Имя-lead2', amount: -300, amountNet: -270 },
    ]);
  });

  it('доли строк сведены с итогом направления до копейки', () => {
    // Два договора с «нет» 1380.05 у каждого (округление строки): сумма 2760.10,
    // а итог направления 3000.10 × 0.92 = 2760.09 — нехватка копейки уходит с последней доли
    const { vsByCategory, rows } = calc({
      contracts: [
        contract('w1', 'cat1', { baseAmount: 100003, closedAt: day('2026-11-12') }),
        contract('w2', 'cat1', {
          baseAmount: 100003,
          signedAt: day('2026-11-20'),
          closedAt: day('2026-11-25'),
        }),
      ],
      assignments: [
        assignment('LEAD', 'lead1', null, '2026-11-14'),
        assignment('LEAD', 'lead2', '2026-11-15'),
      ],
    });
    const [first, second] = rows;
    const windows = categoryOf(vsByCategory, 'WINDOWS');
    expect(windows.gross).toBe(round2(first!.vsAmount + second!.vsAmount));
    expect(windows.net).toBe(round2(windows.gross * 0.92));
    // Доли строк в сумме дают на копейку больше итога
    expect(round2(first!.vsAmountNet + second!.vsAmountNet)).toBe(round2(windows.net + 0.01));
    expect(windows.leads.map((lead) => [lead.userId, lead.amount, lead.amountNet])).toEqual([
      ['lead1', first!.vsAmount, first!.vsAmountNet],
      ['lead2', second!.vsAmount, round2(second!.vsAmountNet - 0.01)],
    ]);
  });

  it('ведущий не назначен — фонд направления показан, разрез пуст', () => {
    const { vsByCategory } = calc();
    expect(categoryOf(vsByCategory, 'WINDOWS')).toMatchObject({
      gross: 5700,
      net: 5244,
      userId: null,
      userName: null,
      leads: [],
    });
    expect(categoryOf(vsByCategory, 'DOORS')).toMatchObject({
      gross: -300,
      net: -276,
      userId: null,
      userName: null,
      leads: [],
    });
  });

  it('направление без договоров в периоде — нули и пустой разрез', () => {
    expect(categoryOf(calc().vsByCategory, 'CEILING')).toEqual({
      categoryId: 'cat3',
      categoryCode: 'CEILING',
      categoryName: 'Потолки',
      vsPercent: 1.5,
      gross: 0,
      net: 0,
      userId: null,
      userName: null,
      leads: [],
    });
  });
});

describe('buildBrigadierSummary — бригадирский фонд по получателям', () => {
  // Фонды строк: w1 3000 (2100 + 900), w2 6000 (4200 + 1800), w3 2400 (2100 + 900 − 600), d1 −600
  it('один бригадир на весь период — весь фонд у него', () => {
    expect(calc({ assignments: [assignment('BRIGADIER', 'brig1')] }).brigadier).toEqual({
      userId: 'brig1',
      userName: 'Фамилия-brig1 Имя-brig1',
      total: 10800,
      totalNet: 9936,
      brigadiers: [part('brig1', 10800)],
    });
  });

  it('смена бригадира внутри периода делит фонд по датам событий', () => {
    const { brigadier } = calc({
      assignments: [
        assignment('BRIGADIER', 'brig1', null, '2026-11-14'),
        assignment('BRIGADIER', 'brig2', '2026-11-15'),
      ],
    });
    // Прежнему — заключения и закрытие 12.11 (2100 + 4200 + 2100 + 900), новому — закрытия после
    // смены и оба возврата (900 + 1800 − 600 − 600)
    expect(brigadier.brigadiers).toEqual([part('brig1', 9300), part('brig2', 1500)]);
    expect(brigadier).toMatchObject({
      userId: 'brig2',
      userName: 'Фамилия-brig2 Имя-brig2',
      total: 10800,
      totalNet: 9936,
    });
  });

  it('бригадир не назначен — итог фонда есть, разрез пуст', () => {
    expect(calc().brigadier).toEqual({
      userId: null,
      userName: null,
      total: 10800,
      totalNet: 9936,
      brigadiers: [],
    });
  });
});
