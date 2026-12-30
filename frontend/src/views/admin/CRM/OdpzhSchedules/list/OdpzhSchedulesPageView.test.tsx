/**
 * Таблица план-графика ОДПЖ: объединённые колонки («№ / дата», «Клиент / адрес», «Монтаж»)
 * и «Действия» — заказ-наряды договора и ведомость авансов (см. OdpzhSchedulesPageView).
 */
import { fireEvent, render, screen, within } from '@testing-library/react';

import type { ReactNode } from 'react';

import type { InstallerAdvanceSheetSummary } from '@/shared/api/crm/admin-installer-advance-sheets';
import type { OdpzhScheduleRow } from '@/shared/api/crm/admin-odpzh-schedules';

import { OdpzhSchedulesPageView } from './OdpzhSchedulesPageView';
import type { OdpzhSchedulesPageModel } from './hooks/useOdpzhSchedulesPage';

// Стили-модули в jest не транслируются: достаточно имён классов
function mockStyle() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}
jest.mock('./odpzh-schedules.module.css', mockStyle);
jest.mock('@/shared/ui/admin/DataTable/DataTable.module.css', mockStyle);
jest.mock('@/views/admin/ContractDocuments/styles/base.module.css', mockStyle);
jest.mock('@/views/admin/ContractDocuments/styles/contracts-list-hub.module.css', mockStyle);
jest.mock('@/views/admin/ContractDocuments/styles/estimates-workspace.module.css', mockStyle);
jest.mock('@/views/admin/ContractDocuments/styles/work-order-distribution.module.css', mockStyle);

const mockState = { role: 'SUPER_ADMIN' };

jest.mock('@/features/auth', () => ({
  useAuth: () => ({ user: { role: mockState.role } }),
}));

jest.mock('@/shared/ui/admin/AdminTableIconButton', () => ({
  AdminTableIconButton: ({
    children,
    ...rest
  }: { children: ReactNode } & Record<string, unknown>) => (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    <button type="button" {...(rest as any)}>
      {children}
    </button>
  ),
}));
jest.mock('@/shared/ui/admin/AdminToolbarIconButton', () => ({
  AdminListRefreshButton: () => <button type="button">Обновить</button>,
}));
jest.mock('@/shared/ui/admin/AdminTablePagination', () => ({
  AdminTablePagination: () => null,
}));
jest.mock('@/shared/ui/admin/AdminSaveNotice', () => ({
  AdminSaveNotice: ({ visible, children }: { visible: boolean; children?: ReactNode }) =>
    visible ? <span role="status">{children}</span> : null,
}));
jest.mock('@/views/admin/CRM/shared/CollapsibleFiltersPanel', () => ({
  CollapsibleFiltersPanel: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
jest.mock('@/views/admin/CRM/shared/PaidPercentBadge', () => ({
  PaidPercentBadge: ({ percent }: { percent: number }) => <span>опл. {percent}%</span>,
}));
jest.mock('@/views/admin/CRM/shared/SalaryAdvancesHoverTooltip', () => ({
  SalaryAdvancesHoverTooltip: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
jest.mock('@/views/admin/CRM/shared/SalaryOverpayBadge', () => ({
  SalaryOverpayBadge: () => null,
}));
jest.mock('./OdpzhSchedulesRulesInfoTip', () => ({
  OdpzhSchedulesRulesInfoTip: () => null,
}));
jest.mock('./OdpzhSchedulesGanttTimeline', () => ({
  OdpzhSchedulesGanttTimeline: () => null,
}));

// Модалки — метки с пропсами: проверяем, с чем их открыли
jest.mock(
  '@/views/admin/ContractDocuments/packages/platform/hub/workOrders/PackageWorkOrdersHubListModal',
  () => ({
    PackageWorkOrdersHubListModal: ({ packageId }: { packageId: string }) => (
      <div data-testid="work-orders-hub">{packageId}</div>
    ),
  })
);
jest.mock(
  '@/views/admin/CRM/InstallerAdvanceSheets/shared/InstallerAdvanceSheetCreateModal',
  () => ({
    InstallerAdvanceSheetCreateModal: ({
      isOpen,
      installerId,
      items,
      onCreated,
    }: {
      isOpen: boolean;
      installerId?: string;
      items?: Array<{ packageId: string; label: string }>;
      onCreated?: (sheet: { number: number }) => void;
    }) =>
      isOpen ? (
        <div
          data-testid="create-sheet"
          data-installer={installerId ?? ''}
          data-package={items?.[0]?.packageId ?? ''}
          data-label={items?.[0]?.label ?? ''}
        >
          <button type="button" onClick={() => onCreated?.({ number: 42 })}>
            mock-created
          </button>
        </div>
      ) : null,
  })
);
jest.mock(
  '@/views/admin/CRM/InstallerAdvanceSheets/shared/AdvanceSheetInstallerPickerModal',
  () => ({
    AdvanceSheetInstallerPickerModal: ({
      isOpen,
      installers,
      onPick,
    }: {
      isOpen: boolean;
      installers: Array<{ id: string; fullName: string }>;
      onPick: (installerId: string) => void;
    }) =>
      isOpen ? (
        <div data-testid="installer-picker">
          {installers.map((installer) => (
            <button key={installer.id} type="button" onClick={() => onPick(installer.id)}>
              {installer.fullName}
            </button>
          ))}
        </div>
      ) : null,
  })
);
jest.mock(
  '@/views/admin/CRM/InstallerAdvanceSheets/shared/InstallerAdvanceSheetDetailModal',
  () => ({
    InstallerAdvanceSheetDetailModal: ({
      isOpen,
      sheetId,
      onClose,
    }: {
      isOpen: boolean;
      sheetId: string;
      onClose: () => void;
    }) =>
      isOpen ? (
        <div data-testid="sheet-detail" data-sheet={sheetId}>
          <button type="button" onClick={onClose}>
            close-detail
          </button>
        </div>
      ) : null,
  })
);

/** Договор 3742п-7 (потолки): один прикреплённый мастер, монтаж запланирован. */
function makeRow(overrides: Partial<OdpzhScheduleRow> = {}): OdpzhScheduleRow {
  return {
    id: 'pkg-3742',
    contractNumber: '3742п-7',
    kind: 'CEILINGS',
    status: 'IN_PROGRESS',
    customerName: 'Астапов Дмитрий',
    customerAddress: 'г. Мурманск Бабикова 12 кв 56',
    customerPhone: null,
    objectDescription: '2 потолка',
    managerNote: null,
    contractSum: 47801,
    paidPercent: 100,
    contractDate: '2026-12-08',
    workPeriodDays: 50,
    contractEndDate: '2027-02-15',
    deadlineDaysLeft: 59,
    deadlineWarning: null,
    installerNames: ['Тутунару И.'],
    attachedInstallers: [{ id: 'inst-1', fullName: 'Тутунару И.', grade: '5 разряд' }],
    workOrderDistribution: { status: 'full', totalRows: 11, assignedRows: 11 },
    nearestInstallationDate: '2026-12-17',
    lastInstallationDate: '2026-12-17',
    installationsDoneCount: 0,
    installationsTotalCount: 1,
    allInstallationsDone: false,
    lastCompletedInstallationDate: null,
    closedAt: null,
    entriesCount: 1,
    entries: [],
    createdAt: '2026-12-08T09:22:02.695Z',
    updatedAt: '2026-12-15T11:39:53.781Z',
    ...overrides,
  };
}

/** Невыплаченная ведомость мастера (как в списке расчётников). */
function makeSheet(number: number, overrides: Partial<InstallerAdvanceSheetSummary> = {}) {
  return {
    id: `sheet-${number}`,
    number,
    createdAt: '2026-12-30T10:00:00.000Z',
    note: null,
    installer: { id: 'inst-1', name: 'Иванов Иван', grade: '6' },
    createdBy: null,
    deletedAt: null,
    deletedBy: null,
    status: 'PENDING',
    itemsCount: 2,
    paidCount: 0,
    questionCount: 0,
    totalAmount: 45_000,
    paidAmount: 0,
    ...overrides,
  } satisfies InstallerAdvanceSheetSummary;
}

function makeModel(
  rows: OdpzhScheduleRow[],
  options: { unpaidAdvanceSheets?: InstallerAdvanceSheetSummary[] } = {}
) {
  const refresh = jest.fn();
  const refreshUnpaidAdvanceSheets = jest.fn();
  const model = {
    statusFilter: 'ALL',
    setStatusFilter: jest.fn(),
    viewMode: 'list',
    setViewMode: jest.fn(),
    directionFilter: 'ALL',
    setDirectionFilter: jest.fn(),
    search: '',
    setSearch: jest.fn(),
    items: rows,
    pagedItems: rows,
    page: 1,
    setPage: jest.fn(),
    limit: 30,
    setLimit: jest.fn(),
    loading: false,
    message: null,
    setMessage: jest.fn(),
    statusCounts: {
      ALL: rows.length,
      NEW: 0,
      IN_PROGRESS: rows.length,
      INSTALLATIONS_DONE: 0,
      CLOSED: 0,
    },
    refresh,
    unpaidAdvanceSheets: options.unpaidAdvanceSheets ?? [],
    refreshUnpaidAdvanceSheets,
  } as unknown as OdpzhSchedulesPageModel;
  return { model, refresh, refreshUnpaidAdvanceSheets };
}

function renderPage(rows: OdpzhScheduleRow[], options?: Parameters<typeof makeModel>[1]) {
  const { model, refresh, refreshUnpaidAdvanceSheets } = makeModel(rows, options);
  render(<OdpzhSchedulesPageView model={model} />);
  return { refresh, refreshUnpaidAdvanceSheets };
}

/** Строка таблицы с данными договора (не заголовок секции). */
function contractRow(): HTMLElement {
  return screen.getByText('3742п-7').closest('tr') as HTMLElement;
}

beforeEach(() => {
  mockState.role = 'SUPER_ADMIN';
});

describe('OdpzhSchedulesPageView: таблица списка', () => {
  it('10 колонок: объединённые «№ / дата», «Клиент / адрес», «Монтаж» и «Действия»', () => {
    renderPage([makeRow()]);

    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual([
      '№ / дата',
      'Направление',
      'Клиент / адрес',
      'Стоимость',
      'З/п',
      'Срок договора',
      'Монтаж',
      'Примечание',
      'Статус',
      'Действия',
    ]);
    expect(within(contractRow()).getAllByRole('cell')).toHaveLength(10);
  });

  it('в объединённых ячейках — вся информация прежних колонок', () => {
    renderPage([makeRow()]);

    const row = contractRow();
    const [numberCell, , customerCell, , , , installCell] = within(row).getAllByRole('cell');

    // № + дата (+ описание работ второй строкой)
    expect(within(numberCell).getByText('3742п-7')).toBeInTheDocument();
    expect(within(numberCell).getByText('от 08.12.2026')).toBeInTheDocument();
    expect(within(numberCell).getByText('2 потолка')).toBeInTheDocument();
    // Клиент + адрес
    expect(within(customerCell).getByText('Астапов Дмитрий')).toBeInTheDocument();
    expect(within(customerCell).getByText('г. Мурманск Бабикова 12 кв 56')).toBeInTheDocument();
    // Монтажники + монтаж
    expect(within(installCell).getByText('Тутунару И.')).toBeInTheDocument();
    expect(within(installCell).getByText('17.12.2026')).toBeInTheDocument();
  });

  it('без монтажников в ячейке «Монтаж» — прочерк и дата монтажа', () => {
    renderPage([makeRow({ installerNames: [], attachedInstallers: [] })]);

    const installCell = within(contractRow()).getAllByRole('cell')[6];
    expect(installCell).toHaveTextContent('—');
    expect(installCell).toHaveTextContent('17.12.2026');
  });

  it('нет ни монтажников, ни монтажа — один прочерк', () => {
    renderPage([
      makeRow({
        status: 'NEW',
        installerNames: [],
        attachedInstallers: [],
        nearestInstallationDate: null,
      }),
    ]);

    const installCell = within(contractRow()).getAllByRole('cell')[6];
    expect(installCell).toHaveTextContent(/^—$/);
  });

  it('все монтажи выполнены — метка «Монтаж выполнен» с датой под монтажниками', () => {
    renderPage([
      makeRow({
        status: 'INSTALLATIONS_DONE',
        allInstallationsDone: true,
        installationsDoneCount: 1,
        lastCompletedInstallationDate: '2026-12-17',
        nearestInstallationDate: null,
      }),
    ]);

    const installCell = within(contractRow()).getAllByRole('cell')[6];
    expect(installCell).toHaveTextContent('Монтаж выполнен');
    expect(installCell).toHaveTextContent('17.12.2026');
  });
});

describe('OdpzhSchedulesPageView: действия по договору', () => {
  it('«Заказ-наряды» открывает заказ-наряды пакета строки (id строки — id пакета)', () => {
    renderPage([makeRow()]);

    fireEvent.click(within(contractRow()).getByRole('button', { name: 'Заказ-наряды' }));

    expect(screen.getByTestId('work-orders-hub')).toHaveTextContent('pkg-3742');
  });

  it('иконка «Заказ-наряды» подсвечена и подписана по распределению позиций', () => {
    renderPage([makeRow()]);

    const button = within(contractRow()).getByRole('button', { name: 'Заказ-наряды' });
    expect(button).toHaveClass('workOrderDistributedFull');
    expect(button).toHaveAttribute(
      'title',
      'Заказ-наряды договора №3742п-7 — все позиции распределены мастерам (11 из 11)'
    );
  });

  it('«Создать ведомость»: один мастер — ведомость сразу с договором и этим мастером', () => {
    renderPage([makeRow()]);

    fireEvent.click(within(contractRow()).getByRole('button', { name: 'Создать ведомость' }));

    const sheet = screen.getByTestId('create-sheet');
    expect(sheet).toHaveAttribute('data-package', 'pkg-3742');
    expect(sheet).toHaveAttribute('data-installer', 'inst-1');
    expect(sheet).toHaveAttribute('data-label', '3742п-7 — Астапов Дмитрий');
    expect(screen.queryByTestId('installer-picker')).not.toBeInTheDocument();
  });

  it('«Создать ведомость»: несколько мастеров — сначала выбор мастера', () => {
    renderPage([
      makeRow({
        installerNames: ['Тутунару И.', 'Петров П.'],
        attachedInstallers: [
          { id: 'inst-1', fullName: 'Тутунару И.', grade: '5 разряд' },
          { id: 'inst-2', fullName: 'Петров П.', grade: '—' },
        ],
        workOrderDistribution: { status: 'partial', totalRows: 12, assignedRows: 7 },
      }),
    ]);

    fireEvent.click(within(contractRow()).getByRole('button', { name: 'Создать ведомость' }));
    expect(screen.queryByTestId('create-sheet')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Петров П.' }));
    expect(screen.queryByTestId('installer-picker')).not.toBeInTheDocument();
    expect(screen.getByTestId('create-sheet')).toHaveAttribute('data-installer', 'inst-2');
  });

  it('после создания ведомости — уведомление в шапке и обновление списка', () => {
    const { refresh } = renderPage([makeRow()]);

    fireEvent.click(within(contractRow()).getByRole('button', { name: 'Создать ведомость' }));
    fireEvent.click(screen.getByRole('button', { name: 'mock-created' }));

    expect(screen.getByRole('status')).toHaveTextContent('Ведомость № 42 создана');
    expect(refresh).toHaveBeenCalled();
  });

  it('«Создать ведомость» видна только ролям с правом создания ведомостей', () => {
    mockState.role = 'INSTALLER';
    renderPage([makeRow()]);

    const row = contractRow();
    expect(within(row).getByRole('button', { name: 'Заказ-наряды' })).toBeInTheDocument();
    expect(
      within(row).queryByRole('button', { name: 'Создать ведомость' })
    ).not.toBeInTheDocument();
  });

  it('ответ бэкенда прежней версии (без мастеров и распределения) не ломает таблицу', () => {
    const stale = makeRow() as Partial<OdpzhScheduleRow>;
    delete stale.attachedInstallers;
    delete stale.workOrderDistribution;
    renderPage([stale as OdpzhScheduleRow]);

    const row = contractRow();
    const workOrders = within(row).getByRole('button', { name: 'Заказ-наряды' });
    expect(workOrders).not.toHaveClass('workOrderDistributedFull');
    expect(workOrders).toHaveAttribute('title', 'Заказ-наряды договора №3742п-7');

    // Мастера неизвестны — ведомость открывается с договором, мастер выбирается в форме
    fireEvent.click(within(row).getByRole('button', { name: 'Создать ведомость' }));
    expect(screen.getByTestId('create-sheet')).toHaveAttribute('data-package', 'pkg-3742');
    expect(screen.getByTestId('create-sheet')).toHaveAttribute('data-installer', '');
  });
});

describe('OdpzhSchedulesPageView: чипы подготовленных ведомостей у переключателя вида', () => {
  it('каждая невыплаченная ведомость — чип «мастер · сумма» с подсказкой', () => {
    renderPage([makeRow()], {
      unpaidAdvanceSheets: [makeSheet(7), makeSheet(9, { totalAmount: 5_200.5 })],
    });

    const chips = within(screen.getByLabelText('Невыплаченные ведомости авансов')).getAllByRole(
      'button'
    );
    // Разделитель тысяч в формате ru-RU — неразрывный пробел; для проверки приводим к обычному.
    const normalize = (text: string) => text.replace(/[\u00A0\u202F]/g, ' ');
    expect(chips.map((chip) => normalize(chip.textContent ?? ''))).toEqual([
      'Иванов И. · 45 000 ₽',
      'Иванов И. · 5 200,5 ₽',
    ]);
    expect(chips[0]).toHaveAttribute(
      'title',
      'Ведомость № 7 от 30.12.2026 — Иванов Иван: выдано 0 из 2'
    );
  });

  it('по ведомости с вопросом супер-админа чип жёлтый', () => {
    renderPage([makeRow()], {
      unpaidAdvanceSheets: [makeSheet(7), makeSheet(9, { status: 'QUESTION' })],
    });

    const chips = within(screen.getByLabelText('Невыплаченные ведомости авансов')).getAllByRole(
      'button'
    );
    expect(chips[0]).not.toHaveClass('unpaidSheetChipQuestion');
    expect(chips[1]).toHaveClass('unpaidSheetChipQuestion');
  });

  it('без невыплаченных ведомостей чипов нет', () => {
    renderPage([makeRow()]);

    expect(screen.queryByLabelText('Невыплаченные ведомости авансов')).not.toBeInTheDocument();
  });

  it('клик по чипу открывает ведомость в модалке; закрытие обновляет чипы', () => {
    const { refreshUnpaidAdvanceSheets } = renderPage([makeRow()], {
      unpaidAdvanceSheets: [makeSheet(7)],
    });

    fireEvent.click(
      within(screen.getByLabelText('Невыплаченные ведомости авансов')).getByRole('button')
    );
    expect(screen.getByTestId('sheet-detail')).toHaveAttribute('data-sheet', 'sheet-7');

    fireEvent.click(screen.getByRole('button', { name: 'close-detail' }));
    expect(screen.queryByTestId('sheet-detail')).not.toBeInTheDocument();
    expect(refreshUnpaidAdvanceSheets).toHaveBeenCalledTimes(1);
  });
});
