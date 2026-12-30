/** Логика пагинации списка план-графика ОДПЖ и чипов ведомостей (см. useOdpzhSchedulesPage). */
import { act, renderHook, waitFor } from '@testing-library/react';

import type { InstallerAdvanceSheetSummary } from '@/shared/api/crm/admin-installer-advance-sheets';
import { getInstallerAdvanceSheets } from '@/shared/api/crm/admin-installer-advance-sheets';
import type { OdpzhScheduleRow } from '@/shared/api/crm/admin-odpzh-schedules';
import { getOdpzhSchedules } from '@/shared/api/crm/admin-odpzh-schedules';

import { useOdpzhSchedulesPage } from './useOdpzhSchedulesPage';

jest.mock('@/shared/api/crm/admin-odpzh-schedules', () => ({
  getOdpzhSchedules: jest.fn(),
}));
jest.mock('@/shared/api/crm/admin-installer-advance-sheets', () => ({
  getInstallerAdvanceSheets: jest.fn(),
}));

const mockedGet = getOdpzhSchedules as jest.MockedFunction<typeof getOdpzhSchedules>;
const mockedGetSheets = getInstallerAdvanceSheets as jest.MockedFunction<
  typeof getInstallerAdvanceSheets
>;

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

function makeRow(index: number, overrides: Partial<OdpzhScheduleRow> = {}): OdpzhScheduleRow {
  return {
    id: `row-${index}`,
    contractNumber: `№${index}`,
    kind: 'WINDOWS',
    status: 'NEW',
    customerName: `Клиент ${index}`,
    customerAddress: null,
    customerPhone: null,
    objectDescription: null,
    managerNote: null,
    contractSum: 1000,
    paidPercent: null,
    contractDate: '2026-10-01',
    workPeriodDays: 10,
    contractEndDate: '2026-10-20',
    deadlineDaysLeft: 5,
    deadlineWarning: null,
    installerNames: [],
    attachedInstallers: [],
    workOrderDistribution: { status: null, totalRows: 0, assignedRows: 0 },
    nearestInstallationDate: null,
    lastInstallationDate: null,
    installationsDoneCount: 0,
    installationsTotalCount: 0,
    allInstallationsDone: false,
    lastCompletedInstallationDate: null,
    closedAt: null,
    entriesCount: 0,
    entries: [],
    createdAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-10-01T00:00:00.000Z',
    ...overrides,
  };
}

function seedResponse(rows: OdpzhScheduleRow[]) {
  mockedGet.mockResolvedValue(rows);
}

async function renderPage() {
  const utils = renderHook(() => useOdpzhSchedulesPage());
  await waitFor(() => expect(utils.result.current.loading).toBe(false));
  return utils;
}

beforeEach(() => {
  mockedGet.mockReset();
  mockedGetSheets.mockReset();
  mockedGetSheets.mockResolvedValue({
    data: [],
    total: 0,
    page: 1,
    limit: 20,
    totalPages: 1,
  });
  window.localStorage.clear();
});

describe('пагинация списка ОДПЖ', () => {
  it('по умолчанию 30 записей на первой странице', async () => {
    seedResponse(Array.from({ length: 75 }, (_, i) => makeRow(i)));
    const { result } = await renderPage();

    expect(result.current.limit).toBe(30);
    expect(result.current.page).toBe(1);
    expect(result.current.items).toHaveLength(75);
    expect(result.current.pagedItems).toHaveLength(30);
    expect(result.current.pagedItems[0]?.id).toBe('row-0');
  });

  it('последняя страница содержит остаток записей', async () => {
    seedResponse(Array.from({ length: 75 }, (_, i) => makeRow(i)));
    const { result } = await renderPage();

    act(() => result.current.setPage(3));
    expect(result.current.page).toBe(3);
    expect(result.current.pagedItems).toHaveLength(15);
    expect(result.current.pagedItems[0]?.id).toBe('row-60');
  });

  it('смена размера страницы возвращает на первую страницу', async () => {
    seedResponse(Array.from({ length: 75 }, (_, i) => makeRow(i)));
    const { result } = await renderPage();
    act(() => result.current.setPage(3));

    act(() => result.current.setLimit(50));
    expect(result.current.page).toBe(1);
    expect(result.current.pagedItems).toHaveLength(50);

    act(() => result.current.setLimit(100));
    expect(result.current.page).toBe(1);
    expect(result.current.pagedItems).toHaveLength(75);
  });

  it('смена фильтра статуса возвращает на первую страницу', async () => {
    seedResponse(
      Array.from({ length: 75 }, (_, i) => makeRow(i, { status: i < 35 ? 'NEW' : 'IN_PROGRESS' }))
    );
    const { result } = await renderPage();
    act(() => result.current.setPage(3));

    act(() => result.current.setStatusFilter('NEW'));
    expect(result.current.page).toBe(1);
    expect(result.current.items).toHaveLength(35);
    expect(result.current.pagedItems).toHaveLength(30);
  });

  it('сохранённая страница больше числа страниц возвращается на последнюю', async () => {
    window.localStorage.setItem(
      'admin_odpzh_schedules_pagination',
      JSON.stringify({ page: 5, pageLimit: 30 })
    );
    seedResponse(Array.from({ length: 75 }, (_, i) => makeRow(i)));
    const { result } = await renderPage();

    expect(result.current.page).toBe(3);
    expect(result.current.pagedItems).toHaveLength(15);
  });

  it('страница и размер страницы сохраняются между визитами', async () => {
    seedResponse(Array.from({ length: 75 }, (_, i) => makeRow(i)));
    const first = await renderPage();
    act(() => first.result.current.setPage(2));
    act(() => first.result.current.setLimit(50));
    first.unmount();

    const second = await renderPage();
    expect(second.result.current.limit).toBe(50);
    expect(second.result.current.page).toBe(1); // setLimit сбрасывает страницу — и это сохраняется
  });
});

describe('поиск в списке ОДПЖ', () => {
  it('ответ более раннего запроса не перезаписывает список актуального поиска', async () => {
    seedResponse([]);
    const { result } = await renderPage();
    let resolveEarlier: (rows: OdpzhScheduleRow[]) => void = () => {};
    let resolveLatest: (rows: OdpzhScheduleRow[]) => void = () => {};
    mockedGet
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveEarlier = resolve;
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveLatest = resolve;
          })
      );

    act(() => result.current.setSearch('7751'));
    act(() => result.current.setSearch('7751p'));
    expect(mockedGet).toHaveBeenCalledTimes(3);

    // Ответ на актуальный запрос приходит первым, на предыдущий — с опозданием.
    await act(async () => {
      resolveLatest([makeRow(2)]);
    });
    await act(async () => {
      resolveEarlier([makeRow(1), makeRow(11)]);
    });

    expect(result.current.search).toBe('7751p');
    expect(result.current.items.map((row) => row.id)).toEqual(['row-2']);
    expect(result.current.loading).toBe(false);
  });
});

describe('чипы ведомостей план-графика ОДПЖ', () => {
  it('грузит невылаченные ведомости по всем четырём направлениям ОДПЖ', async () => {
    seedResponse([]);
    mockedGetSheets.mockResolvedValue({
      data: [makeSheet(7), makeSheet(9, { status: 'QUESTION' })],
      total: 2,
      page: 1,
      limit: 20,
      totalPages: 1,
    });
    const { result } = await renderPage();

    expect(mockedGetSheets).toHaveBeenCalledWith({
      unpaid: true,
      packageKind: 'WINDOWS,DOORS,CEILINGS,BLINDS',
      limit: 20,
    });
    expect(result.current.unpaidAdvanceSheets.map((sheet) => sheet.number)).toEqual([7, 9]);
  });

  it('общее обновление списка обновляет и чипы', async () => {
    seedResponse([]);
    const { result } = await renderPage();
    // При открытии страницы ведомости грузятся дважды: отдельным эффектом и внутри refresh() списка.
    expect(mockedGetSheets).toHaveBeenCalledTimes(2);

    act(() => void result.current.refresh());
    await waitFor(() => expect(mockedGetSheets).toHaveBeenCalledTimes(3));
  });

  it('ошибка загрузки ведомостей не мешает списку — чипов нет', async () => {
    mockedGetSheets.mockRejectedValue(new Error('network'));
    seedResponse([makeRow(1)]);
    const { result } = await renderPage();

    expect(result.current.items).toHaveLength(1);
    expect(result.current.unpaidAdvanceSheets).toEqual([]);
    expect(result.current.message).toBeNull();
  });
});
