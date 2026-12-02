/** Настройки расчёта з/п по периодам: нормализация ответа и полезная нагрузка периодов. */
import { apiFetch } from '@/shared/lib/api-fetch';

import {
  type SalaryGlobalParamsPeriod,
  getSalarySettings,
  saveSalaryBrigadier,
  saveSalaryCategoryRates,
  saveSalaryEmployeePeriods,
  saveSalaryEmployeeTransportPeriods,
  saveSalaryGlobalParams,
  saveSalaryMaterialsLeadSpecialist,
  saveSalarySalesPlanPeriods,
} from './admin-salary';

jest.mock('@/shared/lib/api-fetch', () => ({ apiFetch: jest.fn() }));

const mockedApiFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const rates = {
  vsPercent: 1.5,
  splitSign: 0.7,
  splitClose: 0.3,
  managerPercent: 3,
  surveyorPercent: 3,
  brigadierPercent: 0,
  minPrepaidPercent: 0,
};

const params: SalaryGlobalParamsPeriod = {
  id: 'p1',
  dateFrom: null,
  dateTo: null,
  taxPercent: 8,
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
};

const serverSettings = {
  global: {
    brigadierUserId: null,
    brigadierName: null,
    materialsLeadSpecialistUserId: 'u5',
    materialsLeadSpecialistName: 'Ольга Тестова',
    updatedAt: null,
    paramsPeriods: [params],
  },
  employeeSalaries: [{ userId: 'u1', userName: 'Иван Тестов', periods: [] }],
  employeeTransports: [{ userId: 'u2', userName: 'Пётр Тестов', periods: [] }],
  managerSalesPlans: [],
  roles: { MANAGER: 'Менеджер' },
  categories: [
    {
      id: 'c1',
      code: 'WINDOWS',
      name: 'Окна',
      leadSpecialistUserId: null,
      leadSpecialistName: null,
      isActive: true,
      sortOrder: 10,
      ratePeriods: [
        { id: 'r2', dateFrom: '2027-01-01', dateTo: null, ...rates, managerPercent: 4 },
      ],
      rateRules: [],
    },
    {
      id: 'c2',
      code: 'DOORS',
      name: 'Двери',
      leadSpecialistUserId: null,
      leadSpecialistName: null,
      isActive: true,
      sortOrder: 20,
      ratePeriods: [
        { id: 'r3', dateFrom: '2026-12-01', dateTo: null, ...rates, vsPercent: 2 },
        { id: 'r4', dateFrom: null, dateTo: '2026-11-30', ...rates },
      ],
      rateRules: [],
    },
  ],
};

function lastCall(): [string, RequestInit] {
  return mockedApiFetch.mock.calls[mockedApiFetch.mock.calls.length - 1] as unknown as [
    string,
    RequestInit,
  ];
}

describe('getSalarySettings', () => {
  beforeEach(() => {
    mockedApiFetch.mockReset();
  });

  it('ставки направления на сегодня — из периода, действующего на сегодня', async () => {
    mockedApiFetch.mockResolvedValue({ ok: true, json: async () => serverSettings } as Response);

    const settings = await getSalarySettings();
    const windows = settings.categories.find((c) => c.id === 'c1')!;
    // Единственный период начнётся в будущем — до него действуют его же ставки
    expect(windows.managerPercent).toBe(4);
    expect(windows.ratePeriods).toHaveLength(1);

    const doors = settings.categories.find((c) => c.id === 'c2')!;
    expect(doors.vsPercent).toBe(2);
    // Периоды отсортированы хронологически: «с начала учёта» первым
    expect(doors.ratePeriods.map((p) => p.id)).toEqual(['r4', 'r3']);

    // Доплаты «транспортные» — отдельный список по сотрудникам, как оклады
    expect(settings.employeeTransports).toEqual([
      { userId: 'u2', userName: 'Пётр Тестов', periods: [] },
    ]);
    // Ведущий специалист по «Материалам» — назначение синглтона настроек
    expect(settings.global).toMatchObject({
      materialsLeadSpecialistUserId: 'u5',
      materialsLeadSpecialistName: 'Ольга Тестова',
    });
  });

  it('у направления без периодов ставки — нули', async () => {
    mockedApiFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        ...serverSettings,
        categories: [{ ...serverSettings.categories[0], ratePeriods: [] }],
      }),
    } as Response);
    const [category] = (await getSalarySettings()).categories;
    expect(category).toMatchObject({ managerPercent: 0, vsPercent: 0, splitSign: 0 });
  });
});

describe('периоды в запросах сохранения', () => {
  beforeEach(() => {
    mockedApiFetch.mockReset();
    mockedApiFetch.mockResolvedValue({ ok: true, json: async () => ({}) } as Response);
  });

  it('общие параметры: только границы и значения, периоды по хронологии', async () => {
    await saveSalaryGlobalParams([
      { ...params, id: 'p1', dateTo: '2026-12-31' },
      { ...params, id: undefined, dateFrom: '2027-01-01', dateTo: null, taxPercent: 10 },
    ]);
    const [url, init] = lastCall();
    expect(url).toBe('http://localhost:3001/api/v1/admin/salary/settings/global-params');
    expect(init.method).toBe('PUT');
    const body = JSON.parse(String(init.body)) as { periods: Array<Record<string, unknown>> };
    expect(body.periods.map((p) => [p.id, p.dateFrom, p.dateTo, p.taxPercent])).toEqual([
      ['p1', null, '2026-12-31', 8],
      [undefined, '2027-01-01', null, 10],
    ]);
    expect(Object.keys(body.periods[0]!).sort()).toEqual(
      [
        'autoCloseEnforced',
        'autoClosePenaltyRub',
        'cashQrBonusEnforced',
        'cashQrBonusPercent',
        'dateFrom',
        'dateTo',
        'id',
        'materialsManagerPercent',
        'materialsTaxEnforced',
        'materialsVsPercent',
        'salesBonusFirstPlace',
        'salesBonusMinSales',
        'salesBonusSecondPlace',
        'salesBonusThirdPlace',
        'taxPercent',
        'truancyEnforced',
        'workModeEnforced',
        'workModePenaltyRub',
      ].sort()
    );
  });

  it('ставки направления, оклад, транспортные и план уходят на свои маршруты', async () => {
    await saveSalaryCategoryRates('c1', [{ id: 'r1', dateFrom: null, dateTo: null, ...rates }]);
    await saveSalaryEmployeePeriods('u1', [
      { id: undefined, dateFrom: '2026-12-01', dateTo: null, monthlySalary: 50000 },
    ]);
    await saveSalaryEmployeeTransportPeriods('u4', [
      { id: 't1', dateFrom: '2026-12-01', dateTo: null, monthlyAmount: 7000 },
    ]);
    await saveSalarySalesPlanPeriods('u2', [
      {
        id: undefined,
        dateFrom: null,
        dateTo: null,
        threshold1: 1000,
        threshold2: 0,
        threshold3: 0,
        percent1: 5,
        percent2: 0,
        percent3: 0,
      },
    ]);
    await saveSalaryBrigadier('u3');
    await saveSalaryMaterialsLeadSpecialist('u5');

    const urls = mockedApiFetch.mock.calls.map((call) => String(call[0]));
    expect(urls).toEqual([
      'http://localhost:3001/api/v1/admin/salary/settings/categories/c1/rates',
      'http://localhost:3001/api/v1/admin/salary/settings/employee-salaries/u1',
      'http://localhost:3001/api/v1/admin/salary/settings/employee-transports/u4',
      'http://localhost:3001/api/v1/admin/salary/settings/sales-plans/u2',
      'http://localhost:3001/api/v1/admin/salary/settings/global',
      'http://localhost:3001/api/v1/admin/salary/settings/materials-lead-specialist',
    ]);
    expect(JSON.parse(String(mockedApiFetch.mock.calls[0]![1]!.body))).toEqual({
      periods: [{ id: 'r1', dateFrom: null, dateTo: null, ...rates }],
    });
    expect(JSON.parse(String(mockedApiFetch.mock.calls[1]![1]!.body))).toEqual({
      periods: [{ dateFrom: '2026-12-01', dateTo: null, monthlySalary: 50000 }],
    });
    // Доплата: только границы и сумма, в порядке хронологии
    expect(JSON.parse(String(mockedApiFetch.mock.calls[2]![1]!.body))).toEqual({
      periods: [{ id: 't1', dateFrom: '2026-12-01', dateTo: null, monthlyAmount: 7000 }],
    });
    expect(JSON.parse(String(mockedApiFetch.mock.calls[4]![1]!.body))).toEqual({
      brigadierUserId: 'u3',
    });
    expect(JSON.parse(String(mockedApiFetch.mock.calls[5]![1]!.body))).toEqual({
      userId: 'u5',
    });
  });

  it('текст ошибки сервера пробрасывается', async () => {
    mockedApiFetch.mockResolvedValue({
      ok: false,
      json: async () => ({ message: 'Периоды графика пересекаются' }),
    } as Response);
    await expect(saveSalaryGlobalParams([params])).rejects.toThrow('Периоды графика пересекаются');
  });
});
