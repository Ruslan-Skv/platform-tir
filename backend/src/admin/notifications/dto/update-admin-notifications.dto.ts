import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

export class UpdateAdminNotificationsDto {
  @ApiPropertyOptional({ description: 'Включить звук при событиях' })
  @IsOptional()
  @IsBoolean()
  soundEnabled?: boolean;

  @ApiPropertyOptional({ description: 'Громкость звука 0-100', minimum: 0, maximum: 100 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  soundVolume?: number;

  @ApiPropertyOptional({ description: 'Тип звука: beep, ding, chime, bell, custom' })
  @IsOptional()
  @IsIn(['beep', 'ding', 'chime', 'bell', 'custom'])
  soundType?: string;

  @ApiPropertyOptional({ description: 'URL загруженного звука (при soundType=custom)' })
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @IsString()
  customSoundUrl?: string | null;

  @ApiPropertyOptional({ description: 'Браузерные уведомления на рабочем столе' })
  @IsOptional()
  @IsBoolean()
  desktopNotifications?: boolean;

  @ApiPropertyOptional({ description: 'Интервал проверки (секунды)', minimum: 30, maximum: 300 })
  @IsOptional()
  @IsInt()
  @Min(30)
  @Max(300)
  checkIntervalSeconds?: number;

  @ApiPropertyOptional({ description: 'Уведомления о новых отзывах' })
  @IsOptional()
  @IsBoolean()
  notifyOnReviews?: boolean;

  @ApiPropertyOptional({ description: 'Уведомления о новых заказах' })
  @IsOptional()
  @IsBoolean()
  notifyOnOrders?: boolean;

  @ApiPropertyOptional({ description: 'Уведомления о сообщениях в чате поддержки' })
  @IsOptional()
  @IsBoolean()
  notifyOnSupportChat?: boolean;

  @ApiPropertyOptional({ description: 'Уведомления о записи на замер' })
  @IsOptional()
  @IsBoolean()
  notifyOnMeasurementForm?: boolean;

  @ApiPropertyOptional({ description: 'Уведомления о заказе обратного звонка' })
  @IsOptional()
  @IsBoolean()
  notifyOnCallbackForm?: boolean;

  @ApiPropertyOptional({ description: 'Уведомления о письме директору' })
  @IsOptional()
  @IsBoolean()
  notifyOnDirectorForm?: boolean;

  @ApiPropertyOptional({ description: 'Уведомления о заявке на расчёт стоимости' })
  @IsOptional()
  @IsBoolean()
  notifyOnQuoteForm?: boolean;

  @ApiPropertyOptional({ description: 'Заявки с квиза «Мебель на заказ»' })
  @IsOptional()
  @IsBoolean()
  notifyOnQuizMebel?: boolean;

  @ApiPropertyOptional({ description: 'Заявки с квиза «Ремонт и отделка»' })
  @IsOptional()
  @IsBoolean()
  notifyOnQuizRemont?: boolean;

  @ApiPropertyOptional({ description: 'Обратная связь по обучающей платформе' })
  @IsOptional()
  @IsBoolean()
  notifyOnKnowledgeFeedback?: boolean;

  @ApiPropertyOptional({ description: 'Обратная связь по публичному сайту' })
  @IsOptional()
  @IsBoolean()
  notifyOnSiteFeedback?: boolean;

  @ApiPropertyOptional({ description: 'Динамика изучения материалов обучающей платформы' })
  @IsOptional()
  @IsBoolean()
  notifyOnKnowledgeTraining?: boolean;

  @ApiPropertyOptional({ description: 'Учёт рабочего времени (опоздания, ранний уход и т.д.)' })
  @IsOptional()
  @IsBoolean()
  notifyOnWorkDays?: boolean;

  @ApiPropertyOptional({
    description: 'Ответы на запросы сотрудников (выходной / уйти пораньше / прийти попозже)',
  })
  @IsOptional()
  @IsBoolean()
  notifyOnWorkDayRequestReviews?: boolean;

  @ApiPropertyOptional({
    description: 'Невыход на работу (рабочий день не открыт через 60 минут после начала)',
  })
  @IsOptional()
  @IsBoolean()
  notifyOnWorkDayNoShow?: boolean;

  @ApiPropertyOptional({ description: 'Путевой лист (новые задания, правки, выполнение)' })
  @IsOptional()
  @IsBoolean()
  notifyOnWaybills?: boolean;

  @ApiPropertyOptional({ description: 'График монтажей (новые записи, правки, выполнение)' })
  @IsOptional()
  @IsBoolean()
  notifyOnInstallationSchedules?: boolean;

  @ApiPropertyOptional({ description: 'График ремонтов (проекты, записи и статусы)' })
  @IsOptional()
  @IsBoolean()
  notifyOnRepairSchedules?: boolean;

  @ApiPropertyOptional({ description: 'График мебели (проекты, записи и статусы)' })
  @IsOptional()
  @IsBoolean()
  notifyOnFurnitureSchedules?: boolean;

  @ApiPropertyOptional({
    description: 'Изменения статусов замеров (выполнен, отказ, договор)',
  })
  @IsOptional()
  @IsBoolean()
  notifyOnMeasurements?: boolean;

  @ApiPropertyOptional({ description: 'Создание нового замера (/admin/measurements)' })
  @IsOptional()
  @IsBoolean()
  notifyOnMeasurementCreated?: boolean;

  @ApiPropertyOptional({ description: 'Электронное подписание договоров (подписан / отклонён)' })
  @IsOptional()
  @IsBoolean()
  notifyOnContractSigning?: boolean;

  @ApiPropertyOptional({
    description: 'Платёжные ссылки (заказчик сообщил об оплате / оплатил онлайн)',
  })
  @IsOptional()
  @IsBoolean()
  notifyOnPaymentLinks?: boolean;

  @ApiPropertyOptional({ description: 'Договор подписан — Ремонт' })
  @IsOptional()
  @IsBoolean()
  notifyOnContractConcludedRepair?: boolean;

  @ApiPropertyOptional({ description: 'Договор подписан — Окна' })
  @IsOptional()
  @IsBoolean()
  notifyOnContractConcludedWindows?: boolean;

  @ApiPropertyOptional({ description: 'Договор подписан — Двери' })
  @IsOptional()
  @IsBoolean()
  notifyOnContractConcludedDoors?: boolean;

  @ApiPropertyOptional({ description: 'Договор подписан — Потолки' })
  @IsOptional()
  @IsBoolean()
  notifyOnContractConcludedCeilings?: boolean;

  @ApiPropertyOptional({ description: 'Договор подписан — Жалюзи' })
  @IsOptional()
  @IsBoolean()
  notifyOnContractConcludedBlinds?: boolean;

  @ApiPropertyOptional({ description: 'Договор подписан — Мебель' })
  @IsOptional()
  @IsBoolean()
  notifyOnContractConcludedFurniture?: boolean;

  @ApiPropertyOptional({ description: 'Инкассации наличных (журнал ДП)' })
  @IsOptional()
  @IsBoolean()
  notifyOnIncassations?: boolean;

  @ApiPropertyOptional({ description: 'Итоги продаж — каждый 1 млн ₽ за месяц (журнал ДП)' })
  @IsOptional()
  @IsBoolean()
  notifyOnSalesTotals?: boolean;

  @ApiPropertyOptional({ description: 'Ведомости авансов монтажников (создание новой ведомости)' })
  @IsOptional()
  @IsBoolean()
  notifyOnInstallerAdvanceSheets?: boolean;

  @ApiPropertyOptional({
    description: 'Роль для профиля настроек (null/default = для всех, ADMIN, MODERATOR и т.д.)',
  })
  @IsOptional()
  @IsString()
  role?: string | null;
}
