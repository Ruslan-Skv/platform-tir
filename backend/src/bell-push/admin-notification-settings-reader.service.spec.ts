import { AdminNotificationSettingsReaderService } from './admin-notification-settings-reader.service';

function makeService(block: Record<string, unknown> | null = null) {
  const find = jest.fn(async () => block);
  return new AdminNotificationSettingsReaderService({
    adminNotificationsBlock: { findUnique: find, findFirst: find },
  } as never);
}

describe('AdminNotificationSettingsReaderService.getAllowedEventsForRole', () => {
  it('невыходы на работу доступны только суперадмину и админу', async () => {
    const service = makeService();
    const allowed = async (role: string | null) =>
      (await service.getAllowedEventsForRole(role)).notifyOnWorkDayNoShow;

    expect(await allowed('SUPER_ADMIN')).toBe(true);
    expect(await allowed('ADMIN')).toBe(true);
    expect(await allowed('MANAGER')).toBe(false);
    expect(await allowed(null)).toBe(false);
  });

  it('флаг невыходов в профиле роли не открывает событие остальным ролям', async () => {
    const service = makeService({ role: 'MANAGER', notifyOnWorkDayNoShow: true });

    expect((await service.getAllowedEventsForRole('MANAGER')).notifyOnWorkDayNoShow).toBe(false);
  });

  it('остальные события берутся из профиля роли', async () => {
    const service = makeService({ role: 'MANAGER', notifyOnReviews: false });

    const allowed = await service.getAllowedEventsForRole('MANAGER');
    expect(allowed.notifyOnReviews).toBe(false);
    expect(allowed.notifyOnWorkDays).toBe(true);
  });
});
