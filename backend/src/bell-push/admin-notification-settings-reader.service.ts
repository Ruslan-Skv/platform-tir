import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { ADMIN_BELL_ROLES, canReceiveWorkDayNoShow } from './admin-bell-roles';

/** Флаги событий уведомлений — те же ключи, что в NOTIFY_EVENT_KEYS модуля notifications. */
export const READER_NOTIFY_EVENT_KEYS = [
  'notifyOnReviews',
  'notifyOnOrders',
  'notifyOnSupportChat',
  'notifyOnMeasurementForm',
  'notifyOnCallbackForm',
  'notifyOnDirectorForm',
  'notifyOnQuoteForm',
  'notifyOnQuizMebel',
  'notifyOnQuizRemont',
  'notifyOnKnowledgeFeedback',
  'notifyOnSiteFeedback',
  'notifyOnKnowledgeTraining',
  'notifyOnWorkDays',
  'notifyOnWorkDayRequestReviews',
  'notifyOnWorkDayNoShow',
  'notifyOnWaybills',
  'notifyOnInstallationSchedules',
  'notifyOnRepairSchedules',
  'notifyOnFurnitureSchedules',
  'notifyOnMeasurements',
  'notifyOnMeasurementCreated',
  'notifyOnContractSigning',
  'notifyOnPaymentLinks',
  'notifyOnContractConcludedRepair',
  'notifyOnContractConcludedWindows',
  'notifyOnContractConcludedDoors',
  'notifyOnContractConcludedCeilings',
  'notifyOnContractConcludedBlinds',
  'notifyOnContractConcludedFurniture',
  'notifyOnIncassations',
  'notifyOnSalesTotals',
  'notifyOnInstallerAdvanceSheets',
] as const;

type DeliveryOverlay = {
  soundEnabled: boolean;
  soundVolume: number;
  soundType: string;
  customSoundUrl: string | null;
  desktopNotifications: boolean;
  checkIntervalSeconds: number;
};

@Injectable()
export class AdminNotificationSettingsReaderService {
  constructor(private readonly prisma: PrismaService) {}

  findBlockByRole(role: string | null) {
    if (role !== null) {
      return this.prisma.adminNotificationsBlock.findUnique({
        where: { role },
      });
    }
    return this.prisma.adminNotificationsBlock.findFirst({
      where: { role: null },
    });
  }

  getDefaultSettings() {
    return {
      id: 'default',
      role: null as string | null,
      soundEnabled: true,
      soundVolume: 70,
      soundType: 'beep',
      customSoundUrl: null as string | null,
      desktopNotifications: false,
      checkIntervalSeconds: 60,
      notifyOnReviews: true,
      notifyOnOrders: true,
      notifyOnSupportChat: true,
      notifyOnMeasurementForm: true,
      notifyOnCallbackForm: true,
      notifyOnDirectorForm: true,
      notifyOnQuoteForm: true,
      notifyOnQuizMebel: true,
      notifyOnQuizRemont: true,
      notifyOnKnowledgeFeedback: true,
      notifyOnSiteFeedback: true,
      notifyOnKnowledgeTraining: true,
      notifyOnWorkDays: true,
      notifyOnWorkDayRequestReviews: true,
      notifyOnWorkDayNoShow: true,
      notifyOnWaybills: true,
      notifyOnInstallationSchedules: true,
      notifyOnRepairSchedules: true,
      notifyOnFurnitureSchedules: true,
      notifyOnMeasurements: true,
      notifyOnMeasurementCreated: true,
      notifyOnContractSigning: true,
      notifyOnPaymentLinks: true,
      notifyOnContractConcludedRepair: true,
      notifyOnContractConcludedWindows: true,
      notifyOnContractConcludedDoors: true,
      notifyOnContractConcludedCeilings: true,
      notifyOnContractConcludedBlinds: true,
      notifyOnContractConcludedFurniture: true,
      notifyOnIncassations: true,
      notifyOnSalesTotals: true,
      notifyOnInstallerAdvanceSheets: true,
    };
  }

  private async resolveRoleBase(userRole: string | null) {
    const block = userRole
      ? ((await this.findBlockByRole(userRole)) ?? (await this.findBlockByRole(null)))
      : await this.findBlockByRole(null);
    if (!block) return this.getDefaultSettings();
    return block;
  }

  private applyDeliveryOverlay<T extends Record<string, unknown>>(
    base: T,
    overlay: DeliveryOverlay,
  ) {
    return {
      ...base,
      soundEnabled: overlay.soundEnabled,
      soundVolume: overlay.soundVolume,
      soundType: overlay.soundType,
      customSoundUrl: overlay.customSoundUrl,
      desktopNotifications: overlay.desktopNotifications,
      checkIntervalSeconds: overlay.checkIntervalSeconds,
    };
  }

  /**
   * События, доступные роли: их задаёт супер-админ в блоке настроек роли.
   * Супер-админу доступны все события.
   */
  async getAllowedEventsForRole(userRole: string | null) {
    if (userRole === 'SUPER_ADMIN') {
      return Object.fromEntries(READER_NOTIFY_EVENT_KEYS.map((key) => [key, true]));
    }
    const base = await this.resolveRoleBase(userRole);
    const allowed = Object.fromEntries(
      READER_NOTIFY_EVENT_KEYS.map((key) => [key, (base as Record<string, unknown>)[key] ?? true]),
    );
    // Невыходы сотрудников — только суперадмину и админу, независимо от профиля роли.
    if (!canReceiveWorkDayNoShow(userRole)) {
      return { ...allowed, notifyOnWorkDayNoShow: false };
    }
    return allowed;
  }

  async getSettingsForUser(userId: string | undefined, userRole: string | null) {
    const base = await this.resolveRoleBase(userRole);
    const allowedEvents = await this.getAllowedEventsForRole(userRole);
    if (userId) {
      const override = await this.prisma.userAdminNotificationOverride.findUnique({
        where: { userId },
      });
      if (override) {
        if (override.deliveryOnly) {
          return { ...this.applyDeliveryOverlay(base, override), allowedEvents };
        }
        // Личные флаги событий действуют только в пределах разрешённых роли событий.
        const events = Object.fromEntries(
          READER_NOTIFY_EVENT_KEYS.map((key) => [
            key,
            allowedEvents[key] === false
              ? false
              : ((override as Record<string, unknown>)[key] ?? true),
          ]),
        );
        return { ...override, role: null, ...events, allowedEvents };
      }
    }
    return { ...base, allowedEvents };
  }

  /**
   * Все активные сотрудники админки, у которых включено событие уведомлений
   * (с учётом настроек роли и личных переопределений «Мои уведомления»).
   * Единый источник получателей для рассылок «всем с включённым чекбоксом».
   */
  async getUserIdsWithEventEnabled(eventFlag: string): Promise<string[]> {
    const users = await this.prisma.user.findMany({
      where: { role: { in: ADMIN_BELL_ROLES }, isActive: true },
      select: { id: true, role: true },
    });
    const checks = await Promise.all(
      users.map(async (user) => {
        const settings = await this.getSettingsForUser(user.id, user.role);
        return (settings as unknown as Record<string, unknown>)[eventFlag] !== false
          ? user.id
          : null;
      }),
    );
    return checks.filter((id): id is string => id !== null);
  }
}
