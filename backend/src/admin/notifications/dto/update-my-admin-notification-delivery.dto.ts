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

/** Личные настройки: доставка + опциональные личные переопределения событий notify*. */
export class UpdateMyAdminNotificationDeliveryDto {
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

  @ApiPropertyOptional({ description: 'Браузерные уведомления на рабочем столе / PWA' })
  @IsOptional()
  @IsBoolean()
  desktopNotifications?: boolean;

  @ApiPropertyOptional({ description: 'Интервал проверки (секунды)', minimum: 30, maximum: 300 })
  @IsOptional()
  @IsInt()
  @Min(30)
  @Max(300)
  checkIntervalSeconds?: number;

  @ApiPropertyOptional({ description: 'Личное переопределение: новые отзывы' })
  @IsOptional()
  @IsBoolean()
  notifyOnReviews?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: новые заказы' })
  @IsOptional()
  @IsBoolean()
  notifyOnOrders?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: чат поддержки' })
  @IsOptional()
  @IsBoolean()
  notifyOnSupportChat?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: заявка на замер' })
  @IsOptional()
  @IsBoolean()
  notifyOnMeasurementForm?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: заявка на обратный звонок' })
  @IsOptional()
  @IsBoolean()
  notifyOnCallbackForm?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: заявка директору' })
  @IsOptional()
  @IsBoolean()
  notifyOnDirectorForm?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: заявка на расчёт' })
  @IsOptional()
  @IsBoolean()
  notifyOnQuoteForm?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: квиз «Мебель»' })
  @IsOptional()
  @IsBoolean()
  notifyOnQuizMebel?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: квиз «Ремонт»' })
  @IsOptional()
  @IsBoolean()
  notifyOnQuizRemont?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: обратная связь по обучению' })
  @IsOptional()
  @IsBoolean()
  notifyOnKnowledgeFeedback?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: обратная связь сайта' })
  @IsOptional()
  @IsBoolean()
  notifyOnSiteFeedback?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: динамика обучения' })
  @IsOptional()
  @IsBoolean()
  notifyOnKnowledgeTraining?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: рабочие дни' })
  @IsOptional()
  @IsBoolean()
  notifyOnWorkDays?: boolean;

  @ApiPropertyOptional({
    description: 'Личное переопределение: ответы на собственные запросы рабочего времени',
  })
  @IsOptional()
  @IsBoolean()
  notifyOnWorkDayRequestReviews?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: невыход на работу' })
  @IsOptional()
  @IsBoolean()
  notifyOnWorkDayNoShow?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: путевые листы' })
  @IsOptional()
  @IsBoolean()
  notifyOnWaybills?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: график монтажей' })
  @IsOptional()
  @IsBoolean()
  notifyOnInstallationSchedules?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: график ремонтов' })
  @IsOptional()
  @IsBoolean()
  notifyOnRepairSchedules?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: график мебели' })
  @IsOptional()
  @IsBoolean()
  notifyOnFurnitureSchedules?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: изменения статусов замеров' })
  @IsOptional()
  @IsBoolean()
  notifyOnMeasurements?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: создание нового замера' })
  @IsOptional()
  @IsBoolean()
  notifyOnMeasurementCreated?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: электронное подписание договоров' })
  @IsOptional()
  @IsBoolean()
  notifyOnContractSigning?: boolean;

  @ApiPropertyOptional({
    description: 'Платёжные ссылки (заказчик сообщил об оплате / оплатил онлайн)',
  })
  @IsOptional()
  @IsBoolean()
  notifyOnPaymentLinks?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: договор подписан — Ремонт' })
  @IsOptional()
  @IsBoolean()
  notifyOnContractConcludedRepair?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: договор подписан — Окна' })
  @IsOptional()
  @IsBoolean()
  notifyOnContractConcludedWindows?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: договор подписан — Двери' })
  @IsOptional()
  @IsBoolean()
  notifyOnContractConcludedDoors?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: договор подписан — Потолки' })
  @IsOptional()
  @IsBoolean()
  notifyOnContractConcludedCeilings?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: договор подписан — Жалюзи' })
  @IsOptional()
  @IsBoolean()
  notifyOnContractConcludedBlinds?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: договор подписан — Мебель' })
  @IsOptional()
  @IsBoolean()
  notifyOnContractConcludedFurniture?: boolean;

  @ApiPropertyOptional({ description: 'Личное переопределение: инкассации наличных (журнал ДП)' })
  @IsOptional()
  @IsBoolean()
  notifyOnIncassations?: boolean;

  @ApiPropertyOptional({
    description: 'Личное переопределение: итоги продаж — каждый 1 млн ₽ за месяц (журнал ДП)',
  })
  @IsOptional()
  @IsBoolean()
  notifyOnSalesTotals?: boolean;

  @ApiPropertyOptional({
    description: 'Личное переопределение: ведомости авансов монтажников',
  })
  @IsOptional()
  @IsBoolean()
  notifyOnInstallerAdvanceSheets?: boolean;
}
