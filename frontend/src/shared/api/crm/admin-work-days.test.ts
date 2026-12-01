/** Периоды индивидуального графика: сервер отдаёт даты как ISO-дату-время, клиент хранит «ГГГГ-ММ-ДД». */
import { apiFetch } from '@/shared/lib/api-fetch';

import { getWorkDayUsers, updateWorkDayUser } from './admin-work-days';

jest.mock('@/shared/lib/api-fetch', () => ({ apiFetch: jest.fn() }));

const mockedApiFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const weekly = Object.fromEntries(
  ['1', '2', '3', '4', '5', '6', '7'].map((key) => [
    key,
    { enabled: true, startTime: '09:00', endTime: '18:00', gracePeriodMinutes: 10 },
  ])
);

const serverUser = {
  id: 'u1',
  email: 'u@example.test',
  firstName: 'Иван',
  lastName: 'Тестов',
  role: 'MANAGER',
  officeId: null,
  workDayTrackingEnabled: true,
  workDaySchedulePeriods: [
    {
      id: 'p1',
      dateFrom: '2026-11-16T00:00:00.000Z',
      dateTo: '2026-11-30T00:00:00.000Z',
      weeklySchedule: weekly,
    },
    { id: 'p2', dateFrom: '2026-12-01T00:00:00.000Z', dateTo: null, weeklySchedule: weekly },
  ],
  office: null,
};

const firstCall = () => mockedApiFetch.mock.calls[0] as unknown as [string, RequestInit];

describe('периоды графика в API-клиенте', () => {
  beforeEach(() => {
    mockedApiFetch.mockReset();
  });

  it('getWorkDayUsers приводит даты периодов к «ГГГГ-ММ-ДД»', async () => {
    mockedApiFetch.mockResolvedValue({ ok: true, json: async () => [serverUser] } as Response);

    const [user] = await getWorkDayUsers();

    expect(user.workDaySchedulePeriods.map((period) => [period.dateFrom, period.dateTo])).toEqual([
      ['2026-11-16', '2026-11-30'],
      ['2026-12-01', null],
    ]);
  });

  it('updateWorkDayUser отправляет только периоды и нормализует ответ', async () => {
    mockedApiFetch.mockResolvedValue({ ok: true, json: async () => serverUser } as Response);

    const updated = await updateWorkDayUser('u1', {
      workDaySchedulePeriods: [
        { id: 'p1', dateFrom: '2026-11-16', dateTo: '2026-11-30', weeklySchedule: weekly },
      ],
    });

    const [url, init] = firstCall();
    expect(url).toBe('http://localhost:3001/api/v1/admin/work-days/users/u1');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(String(init.body))).toEqual({
      workDaySchedulePeriods: [
        { id: 'p1', dateFrom: '2026-11-16', dateTo: '2026-11-30', weeklySchedule: weekly },
      ],
    });
    expect(updated.workDaySchedulePeriods[0]?.dateTo).toBe('2026-11-30');
  });

  it('updateWorkDayUser показывает текст ошибки сервера', async () => {
    mockedApiFetch.mockResolvedValue({
      ok: false,
      json: async () => ({ message: 'Периоды графика пересекаются: с 2026-11-16 и с 2026-11-20' }),
    } as Response);

    await expect(updateWorkDayUser('u1', { workDayTrackingEnabled: false })).rejects.toThrow(
      'Периоды графика пересекаются'
    );
  });
});
