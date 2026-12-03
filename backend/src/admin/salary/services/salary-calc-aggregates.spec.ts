import {
  aggregateByOffice,
  aggregateByPeople,
  contractStats,
  netTotalOf,
} from './salary-calc-aggregates';
import { buildSalaryCalcRows, type SalaryCalcContract } from './salary-calc-rows';
import type { SalaryMaterialsRow } from './salary-materials-rows';
import { SalaryRateResolver } from './salary-rate-resolver';

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

const category = (id: string, code: string, name: string) => ({
  id,
  code,
  name,
  isActive: true,
  sortOrder: 1,
  createdAt: day('2026-01-01'),
  updatedAt: day('2026-01-01'),
});

/** Ставка направления: менеджер и замерщик по 3%, бригадир 3%, налог с фондов 8%. */
const rates = (categoryId: string) => ({
  id: `r-${categoryId}`,
  categoryId,
  dateFrom: null,
  dateTo: null,
  vsPercent: 1.5,
  splitSign: 0.7,
  splitClose: 0.3,
  managerPercent: 3,
  surveyorPercent: 3,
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

function contract(
  id: string,
  fields: {
    officeId?: 'office1' | 'office2';
    categoryId?: 'cat1' | 'cat2';
  } & Record<string, unknown> = {},
) {
  const officeId = fields.officeId ?? 'office1';
  const categoryId = fields.categoryId ?? 'cat1';
  return {
    id,
    officeId,
    categoryId,
    number: id,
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
    office: { id: officeId, name: officeId === 'office1' ? 'Офис 1' : 'Офис 2' },
    category:
      categoryId === 'cat1'
        ? category('cat1', 'WINDOWS', 'Окна')
        : category('cat2', 'DOORS', 'Двери'),
    manager: null,
    surveyor: null,
    extraBills: [],
    ...fields,
  } as unknown as SalaryCalcContract;
}

/** Договоры периода: три с событиями ноября и один с возвратом 25.11 по закрытому в октябре договору. */
const contracts = (): SalaryCalcContract[] => [
  contract('c1'),
  // Без замера: з/п замерщика не считается
  contract('c2', {
    officeId: 'office2',
    baseAmount: 50000,
    surveyorHandled: false,
    surveyorName: null,
  }),
  // Менеджер без учётной записи — только имя
  contract('c3', {
    categoryId: 'cat2',
    managerId: null,
    managerName: 'Свободный Менеджер',
    signedAt: day('2026-11-05'),
    closedAt: day('2026-11-25'),
  }),
  contract('c4', {
    officeId: 'office2',
    categoryId: 'cat2',
    signedAt: day('2026-10-10'),
    closedAt: day('2026-10-20'),
    extraBills: [
      {
        id: 'b4',
        contractId: 'c4',
        amount: -20000,
        date: day('2026-11-25'),
        note: null,
        createdAt: day('2026-11-25'),
      },
    ],
  }),
];

function rows(
  contractsList: SalaryCalcContract[] = contracts(),
  paramsList: ReturnType<typeof params>[] = [params(null, null)],
) {
  return buildSalaryCalcRows({
    contracts: contractsList,
    resolver: new SalaryRateResolver({
      params: paramsList,
      rates: [rates('cat1'), rates('cat2')],
      rules: [],
      salaries: [],
      transports: [],
      plans: [],
      assignments: [],
    } as unknown as ConstructorParameters<typeof SalaryRateResolver>[0]),
    from: day('2026-11-01'),
    to: day('2026-11-30'),
    prepaidByPackage: new Map(),
    paidByPackage: new Map(),
  });
}

/** Оплата «Материалов» с начислением доли менеджера одному человеку. */
function payment(
  managerAmount: number,
  credit: { userId: string | null; userName: string | null },
): SalaryMaterialsRow {
  return {
    managerAmount,
    creditedManagers: [
      {
        ...credit,
        amount: managerAmount,
        substitutedForManagerId: null,
        substitutedForManagerName: null,
      },
    ],
  } as SalaryMaterialsRow;
}

describe('netTotalOf — правило «нет» сумм периода', () => {
  it('налог не менялся — округлённый итог умножается на множитель периода', () => {
    const netTotal = netTotalOf(rows());
    expect(netTotal(1000, 900)).toBe(920);
    expect(netTotal(1000.004, 0)).toBe(920);
  });

  it('налог менялся внутри периода — складываются «нет»-суммы (у каждой налог своей даты)', () => {
    const netTotal = netTotalOf(
      rows(contracts(), [params(null, '2026-11-14', 8), params('2026-11-15', null, 10)]),
    );
    expect(netTotal(1000, 900)).toBe(900);
  });

  it('без строк — «нет»-сумма как есть', () => {
    expect(netTotalOf([])(1000, 900)).toBe(900);
  });
});

describe('aggregateByPeople — личные начисления менеджеров и замерщиков', () => {
  it('менеджеры: договоры и оплаты «Материалов», возвраты уменьшают итог; по убыванию', () => {
    const { byManager, managerPersonalTotal } = aggregateByPeople({
      rows: rows(),
      materialsRows: [
        payment(700, { userId: 'u1', userName: 'Менеджеров Менеджер' }),
        payment(-200, { userId: 'u1', userName: 'Менеджеров Менеджер' }),
        payment(500, { userId: 'u4', userName: 'Менеджеров Четвёртый' }),
        payment(300, { userId: null, userName: null }),
      ],
      netTotal: netTotalOf(rows()),
    });
    expect(byManager).toEqual([
      // c1 3000 + c2 1500 + c4 (−600) + оплаты 700 − 200
      {
        managerId: 'u1',
        managerName: 'Менеджеров Менеджер',
        amount: 4400,
        contractsCount: 3,
        materialsPaymentsCount: 2,
      },
      {
        managerId: null,
        managerName: 'Свободный Менеджер',
        amount: 3000,
        contractsCount: 1,
        materialsPaymentsCount: 0,
      },
      {
        managerId: 'u4',
        managerName: 'Менеджеров Четвёртый',
        amount: 500,
        contractsCount: 0,
        materialsPaymentsCount: 1,
      },
    ]);
    expect(managerPersonalTotal).toBe(7900);
  });

  it('замерщики: только договоры с замером, «нет» — по правилу периода', () => {
    const calcRows = rows();
    const { bySurveyor } = aggregateByPeople({
      rows: calcRows,
      materialsRows: [],
      netTotal: netTotalOf(calcRows),
    });
    // c1 3000 + c3 3000 + c4 (−600); c2 без замера
    expect(bySurveyor).toEqual([
      {
        surveyorId: 'u2',
        surveyorName: 'Замерщиков Замерщик',
        amount: 5400,
        amountNet: 4968,
        contractsCount: 3,
      },
    ]);
  });

  it('при смене налога «нет» замерщиков — сумма «нет» строк', () => {
    const calcRows = rows(contracts(), [
      params(null, '2026-11-14', 8),
      params('2026-11-15', null, 10),
    ]);
    const { bySurveyor } = aggregateByPeople({
      rows: calcRows,
      materialsRows: [],
      netTotal: netTotalOf(calcRows),
    });
    // c1 2100 × 0.92 + 900 × 0.9; c3 то же; c4 −600 × 0.9
    expect(bySurveyor[0]).toMatchObject({
      amount: 5400,
      amountNet: 2742 + 2742 - 540,
      contractsCount: 3,
    });
  });
});

describe('aggregateByOffice — начисления офисов × направления', () => {
  it('офиса два, направления внутри — в переданном порядке, «нет» — по правилу периода', () => {
    const calcRows = rows();
    const offices = aggregateByOffice({
      rows: calcRows,
      categories: [category('cat2', 'DOORS', 'Двери'), category('cat1', 'WINDOWS', 'Окна')],
      netTotal: netTotalOf(calcRows),
    });
    expect(offices.map((office) => office.officeName)).toEqual(['Офис 1', 'Офис 2']);
    // Офис 1: «Двери» (c3) и «Окна» (c1) — по 3000 менеджеру, замерщику и бригадиру, ВС 1500
    expect(offices[0]!.byCategory.map((c) => c.categoryCode)).toEqual(['DOORS', 'WINDOWS']);
    expect(offices[0]!.byCategory[0]).toEqual({
      categoryId: 'cat2',
      categoryCode: 'DOORS',
      categoryName: 'Двери',
      managerAmount: 3000,
      surveyorAmount: 3000,
      surveyorAmountNet: 2760,
      vsAmount: 1500,
      vsAmountNet: 1380,
      brigadierAmount: 3000,
      brigadierAmountNet: 2760,
      signedCount: 1,
      signedAmount: 100000,
      closedCount: 1,
      closedAmount: 100000,
      contractsCount: 1,
    });
    expect(offices[0]!.totals).toEqual({
      vsAmount: 3000,
      vsAmountNet: 2760,
      brigadierAmount: 6000,
      brigadierAmountNet: 5520,
    });
    // Офис 2: «Двери» (c4 — только возврат) и «Окна» (c2, 50 000 без замера)
    expect(
      offices[1]!.byCategory.map((c) => [
        c.categoryCode,
        c.managerAmount,
        c.surveyorAmount,
        c.vsAmount,
        c.contractsCount,
        c.signedCount,
        c.closedCount,
      ]),
    ).toEqual([
      ['DOORS', -600, -600, -300, 1, 0, 0],
      ['WINDOWS', 1500, 0, 750, 1, 1, 1],
    ]);
    expect(offices[1]!.totals).toEqual({
      vsAmount: 450,
      vsAmountNet: 414,
      brigadierAmount: 900,
      brigadierAmountNet: 828,
    });
  });

  it('направление без договоров офиса не попадает в список', () => {
    const calcRows = rows([contract('c1')]);
    const [office] = aggregateByOffice({
      rows: calcRows,
      categories: [category('cat2', 'DOORS', 'Двери'), category('cat1', 'WINDOWS', 'Окна')],
      netTotal: netTotalOf(calcRows),
    });
    expect(office!.byCategory.map((c) => c.categoryCode)).toEqual(['WINDOWS']);
  });
});

describe('contractStats — статистика договоров периода', () => {
  it('заключённые — по сумме договора, закрытые — с доп. соглашениями', () => {
    const calcRows = rows([
      contract('c1'),
      contract('c2', { baseAmount: 50000 }),
      contract('c3', {
        closedAt: day('2026-12-05'),
        extraBills: [
          {
            id: 'b3',
            contractId: 'c3',
            amount: 10000,
            date: day('2026-11-26'),
            note: null,
            createdAt: day('2026-11-26'),
          },
        ],
      }),
    ]);
    expect(contractStats(calcRows)).toEqual({
      signedCount: 3,
      signedAmount: 250000,
      closedCount: 2,
      closedAmount: 150000,
    });
  });
});
