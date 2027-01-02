import { applyCrmImport, previewCrmImport } from './admin-crm-import';

jest.mock('@/shared/lib/api-fetch', () => ({ apiFetch: jest.fn() }));

const apiFetchMock = jest.requireMock('@/shared/lib/api-fetch').apiFetch as jest.Mock;

describe('admin-crm-import: API импорта', () => {
  beforeEach(() => {
    apiFetchMock.mockReset();
    localStorage.setItem('admin_token', 'token-1');
  });

  it('предпросмотр: multipart с файлом, вид — в query, авторизация заголовком', async () => {
    apiFetchMock.mockResolvedValue({ ok: true, json: async () => ({ summary: { total: 1 } }) });
    const file = new File(['a,b'], 'клиенты.csv', { type: 'text/csv' });
    const result = await previewCrmImport('customers', file);

    expect(result).toEqual({ summary: { total: 1 } });
    const [url, init] = apiFetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/admin\/crm-import\/preview\?kind=customers$/);
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer token-1');
    expect((init.body as FormData).get('file')).toBe(file);
  });

  it('применение: опции — JSON в query; текст ошибки — из ответа', async () => {
    apiFetchMock.mockResolvedValue({ ok: true, json: async () => ({ runId: 'r' }) });
    const file = new File(['a'], 'a.xlsx');
    await applyCrmImport('measurements', file, { rows: [1, 2], createCustomers: false });

    const [url, init] = apiFetchMock.mock.calls[0] as [string, RequestInit];
    const parsed = new URL(url, 'http://localhost');
    expect(parsed.pathname.endsWith('/admin/crm-import/apply')).toBe(true);
    expect(parsed.searchParams.get('kind')).toBe('measurements');
    expect(JSON.parse(parsed.searchParams.get('options') ?? '{}')).toEqual({
      rows: [1, 2],
      createCustomers: false,
    });
    expect(init.method).toBe('POST');

    apiFetchMock.mockResolvedValue({
      ok: false,
      json: async () => ({ message: ['В файле нет обязательных колонок: Номер договора'] }),
    });
    await expect(applyCrmImport('contracts', file)).rejects.toThrow(
      'В файле нет обязательных колонок: Номер договора'
    );
  });
});
