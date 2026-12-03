import { buildSalaryMaterialsRows, materialsMovementsWhere } from './salary-materials-rows';
import { SalaryRateResolver } from './salary-rate-resolver';

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

const params = (
  dateFrom: string | null,
  dateTo: string | null,
  materials: Partial<{
    materialsManagerPercent: number;
    materialsVsPercent: number;
    materialsTaxEnforced: boolean;
  }> = {},
  taxPercent = 8,
) => ({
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
  materialsManagerPercent: 0,
  materialsVsPercent: 0,
  materialsTaxEnforced: false,
  ...materials,
});

/** Период назначения ведущего по «Материалам» (получатель фонда ВС на дату оплаты). */
const materialsLead = (
  userId: string | null,
  dateFrom: string | null = null,
  dateTo: string | null = null,
) => ({
  id: `a-${userId ?? 'none'}-${dateFrom ?? 'start'}`,
  kind: 'MATERIALS_LEAD' as const,
  categoryId: null,
  userId,
  dateFrom: dateFrom ? day(dateFrom) : null,
  dateTo: dateTo ? day(dateTo) : null,
  user: userId ? { id: userId, firstName: 'Ведущий', lastName: userId } : null,
});

function resolver(
  paramsRows: ReturnType<typeof params>[],
  assignments: ReturnType<typeof materialsLead>[] = [],
) {
  return new SalaryRateResolver({
    params: paramsRows,
    rates: [],
    rules: [],
    salaries: [],
    transports: [],
    plans: [],
    assignments,
  } as unknown as ConstructorParameters<typeof SalaryRateResolver>[0]);
}

/** Оплата «Материалы» журнала ДП (строка money_movements с выбранными полями). */
const movement = (
  id: string,
  paymentDate: string,
  amount: number,
  fields: Partial<{
    managerId: string | null;
    contractNumber: string | null;
    customerName: string | null;
    basis: string | null;
  }> = {},
) => ({
  id,
  paymentDate: day(paymentDate),
  amount,
  basis: fields.basis === undefined ? 'Материалы' : fields.basis,
  contractNumber: fields.contractNumber ?? null,
  customerName: fields.customerName ?? null,
  managerId: fields.managerId === undefined ? 'u1' : fields.managerId,
  manager: { id: 'u1', firstName: 'Иван', lastName: 'Иванов' },
});

function rows(
  movements: ReturnType<typeof movement>[],
  paramsRows: ReturnType<typeof params>[],
  range = { from: '2026-11-01', to: '2026-11-30' },
  assignments: ReturnType<typeof materialsLead>[] = [],
) {
  return buildSalaryMaterialsRows({
    movements: movements as unknown as Parameters<typeof buildSalaryMaterialsRows>[0]['movements'],
    resolver: resolver(paramsRows, assignments),
    from: day(range.from),
    to: day(range.to),
  });
}

describe('buildSalaryMaterialsRows — оплаты «Материалы» журнала ДП', () => {
  it('менеджеру и ВС — свой % от суммы оплаты; налог не применяется, пока не включён', () => {
    const [row] = rows(
      [movement('m1', '2026-11-10', 50000)],
      [params(null, null, { materialsManagerPercent: 3, materialsVsPercent: 2 })],
    );
    expect(row).toMatchObject({
      paymentDate: '2026-11-10',
      amount: 50000,
      managerName: 'Иванов Иван',
      percents: { manager: 3, vs: 2 },
      taxEnforced: false,
      managerAmount: 1500,
      vsAmount: 1000,
      vsAmountNet: 1000,
    });
  });

  it('при включённом налоге фонд ВС уменьшается на налог даты оплаты', () => {
    const [row] = rows(
      [movement('m1', '2026-11-10', 50000)],
      [
        params(null, null, {
          materialsManagerPercent: 3,
          materialsVsPercent: 2,
          materialsTaxEnforced: true,
        }),
      ],
    );
    // Налог менеджеров не касается: 50 000 × 3% = 1 500; ВС: 1 000 × (1 − 8%)
    expect(row).toMatchObject({ managerAmount: 1500, vsAmount: 1000, vsAmountNet: 920 });
  });

  it('ставки и чекбокс налога берутся на дату оплаты', () => {
    const result = rows(
      [movement('m1', '2026-11-15', 20000), movement('m2', '2026-12-05', 20000)],
      [
        params(null, '2026-11-30', { materialsManagerPercent: 3, materialsVsPercent: 2 }),
        params('2026-12-01', null, {
          materialsManagerPercent: 5,
          materialsVsPercent: 2,
          materialsTaxEnforced: true,
        }),
      ],
      { from: '2026-11-01', to: '2026-12-31' },
    );
    expect(
      result.map((r) => [
        r.paymentDate,
        r.percents.manager,
        r.managerAmount,
        r.vsAmountNet,
        r.taxEnforced,
      ]),
    ).toEqual([
      ['2026-11-15', 3, 600, 400, false],
      ['2026-12-05', 5, 1000, 368, true],
    ]);
  });

  it('изъятие (отрицательная сумма) уменьшает начисления', () => {
    const result = rows(
      [movement('m1', '2026-11-10', 30000), movement('m2', '2026-11-20', -10000)],
      [params(null, null, { materialsManagerPercent: 4, materialsVsPercent: 1 })],
    );
    expect(result.map((r) => [r.amount, r.managerAmount, r.vsAmount])).toEqual([
      [30000, 1200, 300],
      [-10000, -400, -100],
    ]);
  });

  it('оплата вне периода не попадает в расчёт', () => {
    const result = rows(
      [
        movement('m1', '2026-10-31', 30000),
        movement('m2', '2026-12-01', 30000),
        movement('m3', '2026-11-30', 30000),
      ],
      [params(null, null, { materialsManagerPercent: 10 })],
    );
    expect(result.map((r) => r.id)).toEqual(['m3']);
  });

  it('строки — по дате оплаты', () => {
    const result = rows(
      [movement('m2', '2026-11-20', 1000), movement('m1', '2026-11-10', 1000)],
      [params(null, null, { materialsManagerPercent: 10 })],
    );
    expect(result.map((r) => r.id)).toEqual(['m1', 'm2']);
  });

  it('без ставок начислений нет', () => {
    const [row] = rows([movement('m1', '2026-11-10', 50000)], [params(null, null)]);
    expect(row).toMatchObject({ managerAmount: 0, vsAmount: 0, vsAmountNet: 0 });
  });
});

describe('materialsMovementsWhere — отбор оплат периода', () => {
  const period = { from: day('2026-11-01'), to: day('2026-11-30') };

  it('без сотрудника — все действующие оплаты «Материалов» периода', () => {
    expect(materialsMovementsWhere(period)).toEqual({
      deletedAt: null,
      direction: 'Материалы',
      paymentDate: { gte: day('2026-11-01'), lte: day('2026-11-30') },
    });
  });

  it('по сотруднику — его оплаты и оплаты тех, кого он подменяет', () => {
    expect(
      materialsMovementsWhere({ ...period, employeeId: 'u1', absentManagerIds: ['u9'] }),
    ).toEqual({
      deletedAt: null,
      direction: 'Материалы',
      paymentDate: { gte: day('2026-11-01'), lte: day('2026-11-30') },
      OR: [{ managerId: 'u1' }, { managerId: { in: ['u9'] } }],
    });
    expect(materialsMovementsWhere({ ...period, employeeId: 'u1' }).OR).toEqual([
      { managerId: 'u1' },
    ]);
  });

  it('ведущий специалист по «Материалам» видит все оплаты', () => {
    expect(
      materialsMovementsWhere({ ...period, employeeId: 'u1', isMaterialsLead: true }),
    ).not.toHaveProperty('OR');
  });

  it('получатель фонда ВС — ведущий по «Материалам» на дату каждой оплаты', () => {
    const rates = [params(null, null, { materialsManagerPercent: 3, materialsVsPercent: 2 })];
    // Ведущий сменился 15.11: оплата до смены — прежнему, после — новому
    const rowsBuilt = rows(
      [movement('m1', '2026-11-10', 50000), movement('m2', '2026-11-20', 50000)],
      rates,
      undefined,
      [materialsLead('lead1', null, '2026-11-14'), materialsLead('lead2', '2026-11-15')],
    );
    expect(rowsBuilt.map((r) => [r.id, r.leadUserId, r.leadUserName, r.vsAmountNet])).toEqual([
      ['m1', 'lead1', 'lead1 Ведущий', 1000],
      ['m2', 'lead2', 'lead2 Ведущий', 1000],
    ]);
  });

  it('ведущий по «Материалам» не назначен — фонд считается, получатель пустой', () => {
    const [row] = rows(
      [movement('m1', '2026-11-10', 50000)],
      [params(null, null, { materialsManagerPercent: 3, materialsVsPercent: 2 })],
    );
    expect(row.vsAmount).toBe(1000);
    expect(row).toMatchObject({ leadUserId: null, leadUserName: null });
  });
});
