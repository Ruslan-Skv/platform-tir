/** «Моя з/п»: плитки с оплатами «Материалы» и доплатой, таблица оплат в личном расчёте. */
import { render, screen, within } from '@testing-library/react';

import type { ReactNode } from 'react';

import type { MySalaryResult } from '@/shared/api/accounting/admin-salary';

import { formatMoney } from '../salary-page.constants';
import { MySalaryPageView } from './MySalaryPageView';
import type { MySalaryPageModel } from './hooks/useMySalaryPage';

/**
 * Сумма в том виде, в каком её находит getByText: текст элемента нормализуется
 * (неразрывные пробелы формата «2 500,00 ₽» схлопываются в обычные), строка запроса — нет.
 */
const money = (value: number) => formatMoney(value).replace(/\s+/g, ' ');

// Стили-модули в jest не транслируются: достаточно имён классов
function mockStyle() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}
jest.mock('../SalaryPage.module.css', mockStyle);
jest.mock('@/views/admin/CRM/MoneyMovements/MoneyMovements.module.css', mockStyle);
jest.mock('@/views/admin/ContractDocuments/styles/base.module.css', mockStyle);
jest.mock('@/views/admin/ContractDocuments/styles/contracts-list-hub.module.css', mockStyle);
jest.mock('@/views/admin/ContractDocuments/styles/editor-chrome.module.css', mockStyle);
jest.mock('@/views/admin/ContractDocuments/styles/estimates-workspace.module.css', mockStyle);
jest.mock('@/shared/ui/admin/AdminToolbarIconButton', () => ({
  AdminListRefreshButton: () => <button type="button">Обновить</button>,
}));
jest.mock('./MySalaryRulesInfoTip', () => ({ MySalaryRulesInfoTip: () => null }));

type MockColumn<T> = { key: string; title?: ReactNode; render?: (row: T) => ReactNode };
type MockTableProps<T> = {
  data: T[];
  columns: Array<MockColumn<T>>;
  keyExtractor: (row: T) => string;
  emptyMessage?: string;
};

// Таблица — простой HTML: ячейки считает настоящим render колонки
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

const result: MySalaryResult = {
  period: { from: '2026-12-01', to: '2026-12-31' },
  employee: { userId: 'u1', userName: 'Иван Иванов' },
  payouts: {
    manager: 2100,
    managerContracts: 1,
    managerMaterialsPayments: 2,
    surveyor: 0,
    surveyorContracts: 0,
    vs: 0,
    vsCategories: [],
    brigadier: 0,
    isBrigadier: false,
    transport: 400,
    total: 2500,
  },
  contracts: [
    {
      id: 'c1',
      number: '77/1',
      categoryName: 'Окна',
      officeName: 'Офис 1',
      signedAt: '2026-12-01',
      closedAt: null,
      customerName: 'Заказчик Договоров',
      baseAmount: 30000,
      roles: ['менеджер'],
      parts: [{ role: 'менеджер', amount: 600 }],
      payout: 600,
    },
  ],
  materialsPayments: [
    {
      id: 'm1',
      paymentDate: '2026-12-02',
      amount: 50000,
      contractNumber: 'ТЕСТ-М-1',
      customerName: 'Заказчик Материалов',
      roles: ['менеджер'],
      parts: [{ role: 'менеджер', amount: 1500 }],
      payout: 1500,
    },
    {
      id: 'm2',
      paymentDate: '2026-12-02',
      amount: 20000,
      contractNumber: null,
      customerName: null,
      roles: ['менеджер'],
      parts: [{ role: 'менеджер', amount: 600, substitutedFor: 'Пётр Петров' }],
      payout: 600,
    },
  ],
};

function renderPage(calc: MySalaryResult) {
  const model = {
    dateFrom: calc.period.from,
    setDateFrom: jest.fn(),
    dateTo: calc.period.to,
    setDateTo: jest.fn(),
    setPeriod: jest.fn(),
    reload: jest.fn(),
    result: calc,
    loading: false,
    error: null,
  } as unknown as MySalaryPageModel;
  return render(<MySalaryPageView model={model} />);
}

/** Строка таблицы с текстом (в шапке и плитках таблиц нет). */
function rowWith(text: string | RegExp): HTMLElement {
  const rows = screen
    .getAllByText(text)
    .map((cell) => cell.closest('tbody tr'))
    .filter((row): row is HTMLElement => row !== null);
  expect(rows.length).toBeGreaterThan(0);
  return rows[0]!;
}

describe('MySalaryPageView — отрисовка личного расчёта', () => {
  it('оплаты «Материалы»: плитка менеджера со счётчиком, отдельная таблица с ролями и подменой', () => {
    renderPage(result);

    // Плитка менеджера: сумма договоров и оплат, в подписи — сколько из них оплат «Материалов»
    const tile = screen.getByText('К выплате за период').closest('div') as HTMLElement;
    expect(within(tile).getByText(money(2500))).toBeTruthy();
    expect(screen.getByText('договоров: 1 · оплат «Материалы»: 2')).toBeTruthy();
    expect(screen.getByText('Транспортные')).toBeTruthy();
    // Счётчик в шапке: договоры и оплаты «Материалы»
    expect(screen.getByText('1 договор · 2 опл. «Материалы»')).toBeTruthy();

    // Таблица оплат «Материалы» — отдельная от договоров
    expect(screen.getByText(/Оплаты «Материалы» в моём расчёте \(2\)/)).toBeTruthy();
    const first = rowWith('ТЕСТ-М-1');
    expect(within(first).getByText(money(50000))).toBeTruthy();
    expect(within(first).getByText('менеджер')).toBeTruthy();
    expect(within(first).getByText(money(1500))).toBeTruthy();
    // Подмена: роль с пометкой, за кого начислено
    const substituted = rowWith(/подмена за Пётр Петров/);
    expect(within(substituted).getByText(money(600))).toBeTruthy();
    // Договор — в своей таблице (направление и стоимость), с оплатами не смешивается
    const contract = rowWith('77/1');
    expect(within(contract).getByText('Окна')).toBeTruthy();
    expect(within(contract).getByText(money(30000))).toBeTruthy();
    expect(within(contract).queryByText('ТЕСТ-М-1')).toBeNull();
  });

  it('без оплат «Материалов» и доплаты: таблицы и плитки не появляются', () => {
    renderPage({
      ...result,
      materialsPayments: undefined,
      payouts: { ...result.payouts, managerMaterialsPayments: 0, transport: 0, total: 600 },
    });
    expect(screen.queryByText(/Оплаты «Материалы» в моём расчёте/)).toBeNull();
    expect(screen.queryByText('Транспортные')).toBeNull();
    expect(screen.getByText('договоров: 1')).toBeTruthy();
  });

  it('нет ни договоров, ни оплат — подсказка вместо таблиц', () => {
    renderPage({
      ...result,
      contracts: [],
      materialsPayments: [],
      payouts: {
        ...result.payouts,
        manager: 0,
        managerContracts: 0,
        managerMaterialsPayments: 0,
        total: 0,
      },
    });
    expect(screen.getByText(/За период начислений нет/)).toBeTruthy();
    expect(screen.queryByText(/Договоры в моём расчёте/)).toBeNull();
  });
});
