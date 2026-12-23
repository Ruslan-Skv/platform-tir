import { AdminBellPushService } from './admin-bell-push.service';

const subscriptions = [
  { userId: 'sa', user: { role: 'SUPER_ADMIN' } },
  { userId: 'admin', user: { role: 'ADMIN' } },
  { userId: 'manager', user: { role: 'MANAGER' } },
  { userId: 'installer', user: { role: 'INSTALLER' } },
];

const payload = { title: 'Событие', body: 'Текст', url: '/admin' };

function makeService(settingsByUser: (userId: string) => Record<string, unknown> = () => ({})) {
  const sendToUser = jest.fn<Promise<void>, [userId: string, payload: unknown]>(
    async () => undefined,
  );
  const service = new AdminBellPushService(
    { adminPushSubscription: { findMany: jest.fn(async () => subscriptions) } } as never,
    {
      getSettingsForUser: jest.fn(async (userId: string) => ({
        desktopNotifications: true,
        ...settingsByUser(userId),
      })),
    } as never,
    { isConfigured: () => true, sendToUser } as never,
  );
  /** Кому ушёл push: notify дождался всех отправок, поэтому список уже полный. */
  const recipients = () => sendToUser.mock.calls.map(([userId]) => userId).sort();
  return { service, recipients };
}

describe('AdminBellPushService.notify', () => {
  it('невыходы на работу уходят только суперадмину и админу', async () => {
    const { service, recipients } = makeService();

    await service.notify('work_day_no_show', payload);

    expect(recipients()).toEqual(['admin', 'sa']);
  });

  it('чекбокс «Невыход на работу» отключает push для роли', async () => {
    const { service, recipients } = makeService((userId) => ({
      notifyOnWorkDayNoShow: userId !== 'admin',
    }));

    await service.notify('work_day_no_show', payload);

    expect(recipients()).toEqual(['sa']);
  });

  it('остальные события учёта рабочего времени приходят всем с включённым чекбоксом', async () => {
    const { service, recipients } = makeService();

    await service.notify('work_day', payload);

    expect(recipients()).toEqual(['admin', 'installer', 'manager', 'sa']);
  });
});
