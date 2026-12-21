import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { parseStringArray } from './external-notify.util';

export type ExternalNotifyEvent =
  | 'order'
  | 'knowledge_feedback'
  | 'site_feedback'
  | 'support_chat'
  | 'review'
  | 'comment'
  | 'knowledge_training'
  | 'work_day'
  | 'waybill'
  | 'installation_schedule'
  | 'repair_schedule'
  | 'furniture_schedule'
  | 'measurement'
  | 'measurement_created'
  | 'contract_concluded'
  | 'remote_help'
  | 'backup';

@Injectable()
export class ExternalNotifySettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async getChannelsForEvent(event: ExternalNotifyEvent) {
    const block = await this.prisma.externalNotifySettings.findUnique({
      where: { id: 'main' },
    });
    if (!block) {
      return { emails: [], telegramIds: [], maxIds: [] };
    }
    switch (event) {
      case 'order':
        return {
          emails: parseStringArray(block.orderNotifyEmails),
          telegramIds: parseStringArray(block.orderNotifyTelegramIds),
          maxIds: parseStringArray(block.orderNotifyMaxIds),
        };
      case 'knowledge_feedback':
        return {
          emails: parseStringArray(block.knowledgeFeedbackNotifyEmails),
          telegramIds: parseStringArray(block.knowledgeFeedbackNotifyTelegramIds),
          maxIds: parseStringArray(block.knowledgeFeedbackNotifyMaxIds),
        };
      case 'site_feedback':
        return {
          emails: parseStringArray(block.siteFeedbackNotifyEmails),
          telegramIds: parseStringArray(block.siteFeedbackNotifyTelegramIds),
          maxIds: parseStringArray(block.siteFeedbackNotifyMaxIds),
        };
      case 'support_chat':
        return {
          emails: parseStringArray(block.supportNotifyEmails),
          telegramIds: parseStringArray(block.supportNotifyTelegramIds),
          maxIds: parseStringArray(block.supportNotifyMaxIds),
        };
      case 'review':
        return {
          emails: parseStringArray(block.reviewNotifyEmails),
          telegramIds: parseStringArray(block.reviewNotifyTelegramIds),
          maxIds: parseStringArray(block.reviewNotifyMaxIds),
        };
      case 'comment':
        return {
          emails: parseStringArray(block.commentNotifyEmails),
          telegramIds: parseStringArray(block.commentNotifyTelegramIds),
          maxIds: parseStringArray(block.commentNotifyMaxIds),
        };
      case 'knowledge_training':
        return {
          emails: parseStringArray(block.knowledgeTrainingNotifyEmails),
          telegramIds: parseStringArray(block.knowledgeTrainingNotifyTelegramIds),
          maxIds: parseStringArray(block.knowledgeTrainingNotifyMaxIds),
        };
      case 'work_day':
        return {
          emails: parseStringArray(block.workDayNotifyEmails),
          telegramIds: parseStringArray(block.workDayNotifyTelegramIds),
          maxIds: parseStringArray(block.workDayNotifyMaxIds),
        };
      case 'waybill':
        return {
          emails: parseStringArray(block.waybillNotifyEmails),
          telegramIds: parseStringArray(block.waybillNotifyTelegramIds),
          maxIds: parseStringArray(block.waybillNotifyMaxIds),
        };
      case 'installation_schedule':
      case 'repair_schedule':
      case 'furniture_schedule':
        return {
          emails: parseStringArray(block.installationScheduleNotifyEmails),
          telegramIds: parseStringArray(block.installationScheduleNotifyTelegramIds),
          maxIds: parseStringArray(block.installationScheduleNotifyMaxIds),
        };
      case 'measurement':
        return {
          emails: parseStringArray(block.measurementNotifyEmails),
          telegramIds: parseStringArray(block.measurementNotifyTelegramIds),
          maxIds: parseStringArray(block.measurementNotifyMaxIds),
        };
      case 'measurement_created':
        return {
          emails: parseStringArray(block.measurementCreatedNotifyEmails),
          telegramIds: parseStringArray(block.measurementCreatedNotifyTelegramIds),
          maxIds: parseStringArray(block.measurementCreatedNotifyMaxIds),
        };
      case 'contract_concluded':
        return {
          emails: parseStringArray(block.contractConcludedNotifyEmails),
          telegramIds: parseStringArray(block.contractConcludedNotifyTelegramIds),
          maxIds: parseStringArray(block.contractConcludedNotifyMaxIds),
        };
      case 'remote_help':
        return {
          emails: parseStringArray(block.remoteHelpNotifyEmails),
          telegramIds: parseStringArray(block.remoteHelpNotifyTelegramIds),
          maxIds: parseStringArray(block.remoteHelpNotifyMaxIds),
        };
      case 'backup':
        return {
          emails: parseStringArray(block.backupNotifyEmails),
          telegramIds: parseStringArray(block.backupNotifyTelegramIds),
          maxIds: parseStringArray(block.backupNotifyMaxIds),
        };
    }
  }
}
