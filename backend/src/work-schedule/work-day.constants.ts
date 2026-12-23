import { UserRole, type WorkDaySettings } from '@prisma/client';

export const DEFAULT_WORK_DAY_SETTINGS: Omit<WorkDaySettings, 'createdAt' | 'updatedAt'> = {
  id: 'main',
  isEnabled: true,
  trackedRoles: [UserRole.MANAGER],
  blockAdminWithoutWorkDay: true,
  requireOfficeIp: true,
  blockMobileDevices: true,
  autoCloseHour: 22,
  autoCloseMinute: 0,
  defaultGracePeriodMinutes: 10,
  autoApprovedRequestTypes: [],
  greetingMessages: [
    'Доброго дня, {имя}! Желаем продуктивной работы.',
    'С добрым утром, {имя}! Отличного рабочего дня!',
    '{имя}, желаем хорошего дня и отличной работы!',
  ],
};

/** Сколько раз можно заново начать рабочий день после ручного завершения (итого до 3 запусков в день). */
export const MAX_WORK_DAY_RESTARTS_PER_DAY = 2;

/** Через сколько минут после ожидаемого начала рабочего дня сотрудник считается не вышедшим на работу. */
export const NO_SHOW_NOTIFY_DELAY_MINUTES = 60;

export const WORK_DAY_RECORD_INCLUDE = {
  office: { select: { id: true, name: true, prefix: true } },
  absences: { orderBy: { startedAt: 'asc' as const } },
} as const;
