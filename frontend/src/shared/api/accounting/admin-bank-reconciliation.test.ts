/** Параметры запроса сверки: пустая «дата до» — открытый период, параметр не отправляется. */
import { apiFetch } from '@/shared/lib/api-fetch';

import { getReconciliationPreview } from './admin-bank-reconciliation';

jest.mock('@/shared/lib/api-fetch', () => ({ apiFetch: jest.fn() }));

const mockedApiFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

function mockOkResponse(): void {
  mockedApiFetch.mockResolvedValue({
    ok: true,
    json: async () => ({}),
  } as Response);
}

/** Параметры запроса из URL единственного вызова apiFetch. */
function requestedParams(): Record<string, string> {
  const url = String(mockedApiFetch.mock.calls[0]?.[0]);
  return Object.fromEntries(new URL(url).searchParams);
}

describe('getReconciliationPreview', () => {
  beforeEach(() => {
    mockedApiFetch.mockReset();
    mockOkResponse();
  });

  it('передаёт обе даты закрытого периода и лаг', async () => {
    await getReconciliationPreview({ dateFrom: '2026-11-01', dateTo: '2026-11-30', lagDays: 3 });

    expect(requestedParams()).toEqual({
      dateFrom: '2026-11-01',
      dateTo: '2026-11-30',
      lagDays: '3',
    });
  });

  it('с пустой «датой до» не отправляет её — период открыт («Весь текущий месяц»)', async () => {
    await getReconciliationPreview({ dateFrom: '2026-12-01', dateTo: '', lagDays: 3 });

    expect(requestedParams()).toEqual({ dateFrom: '2026-12-01', lagDays: '3' });
  });
});
