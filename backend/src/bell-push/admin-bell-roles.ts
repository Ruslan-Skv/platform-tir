import { UserRole } from '@prisma/client';

/** Роли, получающие колокольчик и уведомления админки (без стажёров). */
export const ADMIN_BELL_ROLES: UserRole[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'CONTENT_MANAGER',
  'MODERATOR',
  'SUPPORT',
  'MANAGER',
  'TECHNOLOGIST',
  'PARTNER',
  'BRIGADIER',
  'LEAD_SPECIALIST_FURNITURE',
  'LEAD_SPECIALIST_WINDOWS_DOORS',
  'SURVEYOR',
  'DRIVER',
  'INSTALLER',
];

/** Роли, которым приходят уведомления о невыходе сотрудников на работу. */
export const WORK_DAY_NO_SHOW_NOTIFY_ROLES: UserRole[] = ['SUPER_ADMIN', 'ADMIN'];

export function canReceiveWorkDayNoShow(role: string | null | undefined): boolean {
  return (WORK_DAY_NO_SHOW_NOTIFY_ROLES as readonly string[]).includes(role ?? '');
}
