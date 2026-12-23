import { describe, expect, it } from '@jest/globals';

import type { AdminNotificationsSettings } from '@/shared/api/admin-notifications';
import { canReceiveWorkDayNoShow } from '@/shared/config/admin-roles';

import {
  isNotificationItemEnabled,
  workDayNoShowToBellNotificationItem,
  workDayToBellNotificationItem,
} from './admin-header-notifications.utils';

const allowAll = () => true;

const noShowItem = workDayNoShowToBellNotificationItem({
  id: 'event-1',
  userId: 'user-1',
  userName: 'Иванов Иван',
  workDate: '2026-12-23',
  expectedStart: '09:00',
  occurredAt: '2026-12-23T07:00:00.000Z',
});

const lateItem = workDayToBellNotificationItem({
  id: 'late:day-1',
  kind: 'late',
  kindLabel: 'Опоздание',
  workDayId: 'day-1',
  requestId: null,
  userId: 'user-1',
  userName: 'Иванов Иван',
  workDate: '2026-12-23',
  requestDateTo: null,
  lateMinutes: 15,
  earlyLeaveMinutes: 0,
  occurredAt: '2026-12-23T07:00:00.000Z',
});

describe('невыходы на работу в колокольчике', () => {
  it('показываются только суперадмину и админу', () => {
    expect(isNotificationItemEnabled(noShowItem, null, allowAll, 'SUPER_ADMIN')).toBe(true);
    expect(isNotificationItemEnabled(noShowItem, null, allowAll, 'ADMIN')).toBe(true);
    expect(isNotificationItemEnabled(noShowItem, null, allowAll, 'MANAGER')).toBe(false);
    expect(isNotificationItemEnabled(noShowItem, null, allowAll, undefined)).toBe(false);
  });

  it('остальные события учёта рабочего времени доступны всем с доступом к журналу', () => {
    expect(isNotificationItemEnabled(lateItem, null, allowAll, 'MANAGER')).toBe(true);
  });

  it('без доступа к журналу рабочего времени событие не показывается', () => {
    expect(isNotificationItemEnabled(noShowItem, null, () => false, 'SUPER_ADMIN')).toBe(false);
  });

  it('выключенный чекбокс скрывает событие', () => {
    const settings = { notifyOnWorkDayNoShow: false } as unknown as AdminNotificationsSettings;

    expect(isNotificationItemEnabled(noShowItem, settings, allowAll, 'SUPER_ADMIN')).toBe(false);
    expect(isNotificationItemEnabled(lateItem, settings, allowAll, 'SUPER_ADMIN')).toBe(true);
  });

  it('ведут в журнал рабочего времени сотрудника', () => {
    const workDateLabel = new Date('2026-12-23').toLocaleDateString('ru-RU');

    expect(noShowItem.link).toBe('/admin/crm/work-days?userId=user-1');
    expect(noShowItem.text).toBe(
      `Невыход на работу: Иванов Иван — ${workDateLabel} (начало в 09:00)`
    );
  });
});

describe('canReceiveWorkDayNoShow', () => {
  it('получают только суперадмин и админ', () => {
    expect(canReceiveWorkDayNoShow('SUPER_ADMIN')).toBe(true);
    expect(canReceiveWorkDayNoShow('ADMIN')).toBe(true);
    expect(canReceiveWorkDayNoShow('MANAGER')).toBe(false);
    expect(canReceiveWorkDayNoShow(null)).toBe(false);
  });
});
