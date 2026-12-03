/** Вкладка «Расчёт за период»: отрисовка с «Материалами», доплатой и окладом; старые ведомости без новых полей. */
import { render, screen, within } from '@testing-library/react';

import type { ReactNode } from 'react';

import type { SalaryCalcResult } from '@/shared/api/accounting/admin-salary';
import type { CrmUser, Office } from '@/shared/api/admin-crm';

import {
  SalaryCalcView,
  describeRecipients,
  fundRecipients,
  materialsRecipients,
} from './SalaryCalcView';
import type { SalaryCalcModel } from './hooks/useSalaryCalc';
import { formatMoney, formatMoneyShort } from './salary-page.constants';

/**
 * Сумма в том виде, в каком её находит getByText: текст элемента нормализуется
 * (неразрывные пробелы формата «2 500,00 ₽» схлопываются в обычные), строка запроса — нет.
 */
const money = (value: number) => formatMoney(value).replace(/\s+/g, ' ');
const moneyShort = (value: number) => formatMoneyShort(value).replace(/\s+/g, ' ');

// Стили-модули в jest не транслируются: достаточно имён классов
function mockStyle() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}
jest.mock('./SalaryPage.module.css', mockStyle);
jest.mock('@/views/admin/CRM/MoneyMovements/MoneyMovements.module.css', mockStyle);
jest.mock('@/views/admin/ContractDocuments/styles/contracts-list-hub.module.css', mockStyle);

type MockColumn<T> = { key: string; title?: ReactNode; render?: (row: T) => ReactNode };
type MockTableProps<T> = {
  data: T[];
  columns: Array<MockColumn<T>>;
  keyExtractor: (row: T) => string;
  emptyMessage?: string;
};

// Таблица — простой HTML: ячейки считает настоящим render колонки (это и проверяем)
jest.mock('@/shared/ui/admin/DataTable', () => ({
  DataTable: <T,>({ data, columns, keyExtractor, emptyMessage }: MockTableProps<T>) => (
    <table>
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column.key}>{column.title}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {data.length === 0 ? (
          <tr>
            <td>{emptyMessage}</td>
          </tr>
        ) : (
          data.map((row) => (
            <tr key={keyExtractor(row)}>
              {columns.map((column) => (
                <td key={column.key}>
                  {column.render
                    ? column.render(row)
                    : String((row as Record<string, unknown>)[column.key] ?? '')}
                </td>
              ))}
            </tr>
          ))
        )}
      </tbody>
    </table>
  ),
}));
jest.mock('@/shared/ui/ConfirmModal/ConfirmModal', () => ({ ConfirmModal: () => null }));

const period = { from: '2026-12-01', to: '2026-12-31' };

/** Расчёт за период: менеджер (1 договор + 2 оплаты «Материалов»), оклад, доплата, ведущий ВС. */
const result: SalaryCalcResult = {
  period,
  settings: { taxPercent: 8, netFactor: 0.92 },
  totals: {
    contractsCount: 1,
    managerPersonalTotal: 2100,
    managerPersonalNet: 2100,
    surveyorFund: 0,
    surveyorFundNet: 0,
    brigadierFund: 0,
    brigadierTotal: 0,
    brigadierTotalNet: 0,
    vsTotal: 1400,
    salariesTotal: 50000,
    transportAllowancesTotal: 400,
    salesBonusesTotal: 0,
    salesPlanBonusesTotal: 0,
    cashQrBonusesTotal: 0,
    stats: { signedCount: 1, signedAmount: 100000, closedCount: 0, closedAmount: 0 },
  },
  brigadier: { userId: null, userName: null, total: 0, totalNet: 0 },
  vsByCategory: [],
  byLeadSpecialist: [
    {
      userId: 'lead',
      userName: 'Ведущий ВС',
      categories: ['Материалы'],
      amount: 1400,
      amountNet: 1400,
    },
  ],
  byManager: [
    {
      managerId: 'u1',
      managerName: 'Иван Иванов',
      amount: 2100,
      contractsCount: 1,
      materialsPaymentsCount: 2,
    },
  ],
  bySurveyor: [],
  byOffice: [],
  salaries: [
    {
      userId: 'u1',
      userName: 'Иван Иванов',
      monthlySalary: 50000,
      days: 2,
      violationsCount: 0,
      penalty: 0,
      autoCloseCount: 0,
      autoClosePenalty: 0,
      truancyDays: 0,
      truancyDeduction: 0,
      deductions: [],
      parts: [],
      amount: 50000,
    },
  ],
  transportAllowances: [
    { userId: 'u1', userName: 'Иван Иванов', monthlyAmount: 6200, days: 2, parts: [], amount: 400 },
  ],
  salesBonuses: [],
  salesPlanBonuses: [],
  cashQrBonuses: [],
  materials: {
    managerPercent: 3,
    vsPercent: 2,
    taxEnforced: false,
    leadSpecialistUserId: 'lead',
    leadSpecialistName: 'Ведущий ВС',
    paymentsAmount: 70000,
    managerAmount: 2100,
    vsAmount: 1400,
    vsAmountNet: 1400,
    rows: [
      {
        id: 'm1',
        paymentDate: '2026-12-02',
        amount: 50000,
        contractNumber: 'ТЕСТ-М-1',
        customerName: 'Заказчик Материалов',
        basis: 'Материалы',
        managerId: 'u1',
        managerName: 'Иван Иванов',
        percents: { manager: 3, vs: 2 },
        taxEnforced: false,
        managerAmount: 1500,
        vsAmount: 1000,
        vsAmountNet: 1000,
        creditedManagers: [
          {
            userId: 'u1',
            userName: 'Иван Иванов',
            amount: 1500,
            substitutedForManagerId: null,
            substitutedForManagerName: null,
          },
        ],
        substitutionApplied: false,
      },
      {
        id: 'm2',
        paymentDate: '2026-12-02',
        amount: -10000,
        contractNumber: 'ТЕСТ-М-2',
        customerName: 'Заказчик Материалов',
        basis: 'Материалы',
        managerId: 'u1',
        managerName: 'Иван Иванов',
        percents: { manager: 3, vs: 2 },
        taxEnforced: false,
        managerAmount: -300,
        vsAmount: -200,
        vsAmountNet: -200,
      },
    ],
  },
  rows: [],
};

const offices: Office[] = [{ id: 'o1', name: 'Офис 1' } as unknown as Office];
const users: CrmUser[] = [
  { id: 'u1', lastName: 'Иванов', firstName: 'Иван', email: 'i@example.test' },
  { id: 'lead', lastName: 'Ведущий', firstName: 'ВС', email: 'l@example.test' },
] as unknown as CrmUser[];

function renderView(calc: SalaryCalcResult) {
  const model = {
    isSnapshot: false,
    activeSettlement: undefined,
    result: calc,
    loading: false,
    saving: false,
    deleting: false,
    filtersCollapsed: false,
    dateFrom: calc.period.from,
    dateTo: calc.period.to,
    officeId: '',
    employeeId: '',
    settlements: [],
    deleteTarget: null,
    toggleFiltersCollapsed: jest.fn(),
    setOfficeId: jest.fn(),
    setPeriod: jest.fn(),
    setDateFrom: jest.fn(),
    setDateTo: jest.fn(),
    setEmployeeId: jest.fn(),
    resetFilters: jest.fn(),
    confirmSettlement: jest.fn(),
    closeSettlement: jest.fn(),
    setDeleteTarget: jest.fn(),
    handleDeleteSettlement: jest.fn(),
  } as unknown as SalaryCalcModel;
  return render(<SalaryCalcView model={model} offices={offices} users={users} canEdit />);
}

/** Строки таблиц, где встречается текст. */
function rowsWith(text: string): HTMLElement[] {
  return screen
    .getAllByText(text)
    .map((cell) => cell.closest('tr'))
    .filter((row): row is HTMLElement => row !== null);
}

/** Единственная строка с текстом. */
function rowWith(text: string): HTMLElement {
  const rows = rowsWith(text);
  expect(rows).toHaveLength(1);
  return rows[0]!;
}

describe('SalaryCalcView — отрисовка расчёта', () => {
  it('«Материалы»: фонд ВС, оплаты в расчёте, счётчик у менеджера, источник ведущего', () => {
    renderView(result);

    // Детализация фондов: фонд «Материалов» и пояснение к менеджерам
    const fundRow = rowWith('ВС — Материалы (оплаты ДП)');
    expect(within(fundRow).getByText(money(1400))).toBeTruthy();
    expect(within(fundRow).getByText(/налог не удерживается/)).toBeTruthy();
    expect(within(fundRow).getByText(/Ведущий ВС/)).toBeTruthy();
    const managersFund = rowWith('Менеджеры');
    expect(within(managersFund).getByText(money(2100))).toBeTruthy();
    expect(within(managersFund).getByText(/оплаты «Материалы»/)).toBeTruthy();

    // Таблица оплат «Материалов»: строки с суммами и ставками на дату оплаты
    expect(screen.getByText('Оплаты «Материалы» в расчёте (2)')).toBeTruthy();
    const first = rowWith('ТЕСТ-М-1');
    expect(within(first).getByText('Заказчик Материалов')).toBeTruthy();
    expect(within(first).getByText(money(50000))).toBeTruthy();
    expect(within(first).getByText(money(1500))).toBeTruthy();
    expect(within(first).getByText(money(1000))).toBeTruthy();
    expect(within(first).getByText('3% / 2%')).toBeTruthy();
    const refund = rowWith('ТЕСТ-М-2');
    expect(within(refund).getByText(money(-300))).toBeTruthy();

    // Менеджеры: договоры + оплаты «Материалы» (одно ФИО есть и в плитках, и в других таблицах)
    const managerRows = rowsWith('Иван Иванов').filter(
      (row) => within(row).queryByText('1 + 2 опл.') !== null
    );
    expect(managerRows).toHaveLength(1);
    expect(within(managerRows[0]!).getByText(money(2100))).toBeTruthy();

    // Ведущие специалисты: «Материалы» среди источников фонда
    const leadRows = rowsWith('Ведущий ВС').filter(
      (row) => within(row).queryByText('Материалы') !== null
    );
    expect(leadRows).toHaveLength(1);
    expect(within(leadRows[0]!).getByText(money(1400))).toBeTruthy();

    // Доплата «транспортные» — отдельный блок с суммой
    expect(screen.getByText('Транспортные (доплата)')).toBeTruthy();
    expect(screen.getAllByText(money(400)).length).toBeGreaterThan(0);

    // К выплате всего: менеджеры 2 100 + фонд ВС «Материалов» 1 400 + оклад 50 000 + доплата 400
    const total = screen.getByText('К выплате всего').closest('div') as HTMLElement;
    expect(within(total).getByText(money(53900))).toBeTruthy();
  });

  it('старая ведомость без «Материалов» и доплат: блоки не появляются, ошибок нет', () => {
    const legacy: SalaryCalcResult = {
      ...result,
      materials: undefined,
      transportAllowances: undefined,
      byManager: [{ managerId: 'u1', managerName: 'Иван Иванов', amount: 900, contractsCount: 1 }],
      byLeadSpecialist: [],
      totals: {
        ...result.totals,
        managerPersonalTotal: 900,
        managerPersonalNet: 900,
        vsTotal: 0,
        transportAllowancesTotal: 0,
      },
    };
    renderView(legacy);

    expect(screen.queryByText('ВС — Материалы (оплаты ДП)')).toBeNull();
    expect(screen.queryByText(/Оплаты «Материалы» в расчёте/)).toBeNull();
    expect(screen.queryByText('Транспортные (доплата)')).toBeNull();
    const total = screen.getByText('К выплате всего').closest('div') as HTMLElement;
    // менеджеры 900 + оклад 50 000
    expect(within(total).getByText(money(50900))).toBeTruthy();
  });

  it('оклад по рабочим дням графика: способ деления в строке и расшифровка начисления', () => {
    renderView({
      ...result,
      salaries: [
        {
          ...result.salaries![0]!,
          dayBasis: 'WORK_DAYS',
          days: 11,
          parts: [
            {
              dateFrom: '2026-12-01',
              dateTo: '2026-12-15',
              monthlySalary: 46000,
              divisor: 23,
              days: 11,
              amount: 22000,
            },
          ],
          amount: 22000,
        },
      ],
    });

    // Способ деления — колонкой; подсказка у дней объясняет, откуда дни и сумма
    const table = screen.getByText('Дневная доля').closest('table') as HTMLElement;
    expect(within(table).getByText('по рабочим дням графика')).toBeTruthy();
    const title = within(table).getByText('11').getAttribute('title')?.replace(/\s+/g, ' ');
    expect(title).toBe('01.12.2026 — 15.12.2026 (11 дн. из 23): 22 000,00 ₽');
    expect(within(table).getByText(money(22000))).toBeTruthy();
  });

  it('старая ведомость без способа деления: оклад считается по календарным дням', () => {
    renderView(result);

    const table = screen.getByText('Дневная доля').closest('table') as HTMLElement;
    expect(within(table).getByText('по календарным дням')).toBeTruthy();
    // Расшифровки нет (куски не сохранены) — подсказка говорит, что начисления нет
    const title = within(table).getByText('2').getAttribute('title');
    expect(title).toContain('В периоде начисления нет');
  });
});

describe('получатели фондов на дату события', () => {
  const single = { userId: 'u9', userName: 'Пётр Петров' };

  it('разрез по получателям есть — он и используется', () => {
    const split = [
      { userId: 'u1', userName: 'Иван Иванов', amount: 1050, amountNet: 966 },
      { userId: 'u2', userName: 'Пётр Петров', amount: 450, amountNet: 414 },
    ];
    expect(fundRecipients(split, { amount: 1500, amountNet: 1380 }, single)).toBe(split);
  });

  it('старая ведомость без разреза: весь фонд — один получатель из итога', () => {
    expect(fundRecipients(undefined, { amount: 1500, amountNet: 1380 }, single)).toEqual([
      { userId: 'u9', userName: 'Пётр Петров', amount: 1500, amountNet: 1380 },
    ]);
  });

  it('получатель не назначен или фонд нулевой — пусто', () => {
    expect(
      fundRecipients(undefined, { amount: 1500, amountNet: 1380 }, { userId: null, userName: null })
    ).toEqual([]);
    expect(fundRecipients(undefined, { amount: 0, amountNet: 0 }, single)).toEqual([]);
  });

  it('подпись получателей: один либо «прежний → новый» при смене внутри периода', () => {
    expect(describeRecipients([{ ...single, amount: 1, amountNet: 1 }])).toBe('Пётр Петров');
    expect(
      describeRecipients([
        { userId: 'u1', userName: 'Иван Иванов', amount: 1, amountNet: 1 },
        { userId: 'u2', userName: 'Пётр Петров', amount: 1, amountNet: 1 },
      ])
    ).toBe('Иван Иванов → Пётр Петров');
    expect(describeRecipients([])).toBe('не назначен');
  });

  it('«Материалы»: фонд по ведущим на дату каждой оплаты', () => {
    const recipients = materialsRecipients({
      ...result.materials!,
      leadSpecialistUserId: 'lead',
      leadSpecialistName: 'Ведущий ВС',
      rows: [
        {
          ...result.materials!.rows[0]!,
          id: 'm1',
          vsAmount: 700,
          vsAmountNet: 700,
          leadUserId: 'lead1',
          leadUserName: 'Алексей Старый',
        },
        {
          ...result.materials!.rows[0]!,
          id: 'm2',
          vsAmount: 700,
          vsAmountNet: 700,
          leadUserId: 'lead2',
          leadUserName: 'Борис Новый',
        },
      ],
    });
    expect(recipients).toEqual([
      { userId: 'lead1', userName: 'Алексей Старый', amount: 700, amountNet: 700 },
      { userId: 'lead2', userName: 'Борис Новый', amount: 700, amountNet: 700 },
    ]);
  });

  it('«Материалы» в старой ведомости: один ведущий из итога, даже если в строках его нет', () => {
    const recipients = materialsRecipients({
      ...result.materials!,
      rows: result.materials!.rows.map((row) => ({ ...row, leadUserId: undefined })),
    });
    // Строки фикстуры: оплата 1000 и возврат −200 → фонд 800
    expect(recipients).toEqual([
      { userId: 'lead', userName: 'Ведущий ВС', amount: 800, amountNet: 800 },
    ]);
  });

  it('при смене ведущего внутри периода фонд делится между двумя сотрудниками', () => {
    const changed: SalaryCalcResult = {
      ...result,
      materials: undefined,
      vsByCategory: [
        {
          categoryId: 'c1',
          categoryCode: 'WINDOWS',
          categoryName: 'Окна',
          vsPercent: 1.5,
          gross: 1500,
          net: 1380,
          // На конец периода — новый ведущий (справочно), начисления — по датам событий
          userId: 'u2',
          userName: 'Пётр Петров',
          leads: [
            { userId: 'u1', userName: 'Иван Иванов', amount: 1050, amountNet: 966 },
            { userId: 'u2', userName: 'Пётр Петров', amount: 450, amountNet: 414 },
          ],
        },
      ],
      byLeadSpecialist: [],
      totals: { ...result.totals, vsTotal: 1500, salariesTotal: 0, transportAllowancesTotal: 0 },
      salaries: undefined,
      transportAllowances: undefined,
    };
    renderView(changed);

    // Плитки сотрудников: прежнему ведущему — его доля фонда вместе с з/п менеджера,
    // новому — только его доля (фонд направления поделился по датам событий)
    expect(screen.getByText('3 066,00 ₽')).toBeTruthy();
    expect(screen.getByText('414,00 ₽')).toBeTruthy();
    expect(screen.getByText('ВС 966 ₽')).toBeTruthy();
    expect(screen.getByText('ВС 414 ₽')).toBeTruthy();
    // Детализация фондов: оба получателя в комментарии
    expect(screen.getByText(/ставка ВС 1,5% · получатель: Иван Иванов → Пётр Петров/)).toBeTruthy();
  });

  it('возврат уменьшает плитку того, кто вёл на дату возврата; отрицательный итог тоже показывается', () => {
    const returned: SalaryCalcResult = {
      ...result,
      materials: undefined,
      salaries: undefined,
      transportAllowances: undefined,
      vsByCategory: [
        {
          categoryId: 'c1',
          categoryCode: 'WINDOWS',
          categoryName: 'Окна',
          vsPercent: 1.5,
          // Прежнему ведущему — 1050, новому — 450 и возврат (−300): 1050 + 450 − 300
          gross: 1200,
          net: 1104,
          userId: 'u2',
          userName: 'Пётр Петров',
          leads: [
            { userId: 'u1', userName: 'Иван Иванов', amount: 1050, amountNet: 966 },
            { userId: 'u2', userName: 'Пётр Петров', amount: 150, amountNet: 138 },
          ],
        },
        {
          categoryId: 'c2',
          categoryCode: 'DOORS',
          categoryName: 'Двери',
          vsPercent: 1.5,
          // Направление из одних возвратов: весь минус — ведущему на дату возврата
          gross: -300,
          net: -276,
          userId: 'lead',
          userName: 'Ведущий ВС',
          leads: [{ userId: 'lead', userName: 'Ведущий ВС', amount: -300, amountNet: -276 }],
        },
      ],
      byLeadSpecialist: [],
      totals: { ...result.totals, vsTotal: 900, salariesTotal: 0, transportAllowancesTotal: 0 },
    };
    renderView(returned);

    const tiles = screen.getByLabelText('Итоги по сотрудникам за период');
    // Прежнему ведущему — его доля вместе с з/п менеджера (2 100 + 966), новому — 138 с пояснением
    expect(within(tiles).getByText('3 066,00 ₽')).toBeTruthy();
    expect(within(tiles).getByText('138,00 ₽')).toBeTruthy();
    expect(within(tiles).getByText('ВС 138 ₽')).toBeTruthy();
    // Ведущий «Дверей»: минус показан плиткой (он входит в «К выплате всего»), часть — с минусом
    expect(within(tiles).getByText('Ведущий ВС')).toBeTruthy();
    expect(within(tiles).getByText(money(-276))).toBeTruthy();
    expect(within(tiles).getByText(`ВС ${moneyShort(-276)}`)).toBeTruthy();
    // К выплате всего: менеджеры 2 100 + фонды ВС (1 104 − 276) — как сумма плиток
    const total = screen.getByText('К выплате всего').closest('div') as HTMLElement;
    expect(within(total).getByText(money(2928))).toBeTruthy();
  });
});
