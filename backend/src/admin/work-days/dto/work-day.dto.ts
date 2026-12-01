import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { UserRole, WorkDayExcuseKind, WorkDayRequestType } from '@prisma/client';

export class UpdateWorkDaySettingsDto {
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;

  @IsOptional()
  @IsArray()
  @IsEnum(UserRole, { each: true })
  trackedRoles?: UserRole[];

  @IsOptional()
  @IsBoolean()
  blockAdminWithoutWorkDay?: boolean;

  @IsOptional()
  @IsBoolean()
  requireOfficeIp?: boolean;

  @IsOptional()
  @IsBoolean()
  blockMobileDevices?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  autoCloseHour?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(59)
  autoCloseMinute?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(120)
  defaultGracePeriodMinutes?: number;

  /** Типы запросов, удовлетворяемых автоматически сразу при отправке сотрудником. */
  @IsOptional()
  @IsArray()
  @IsEnum(WorkDayRequestType, { each: true })
  autoApprovedRequestTypes?: WorkDayRequestType[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  greetingMessages?: string[];
}

/** Период индивидуального графика сотрудника в запросе настроек. */
export class WorkDaySchedulePeriodDto {
  /** id существующего периода (обновление); без id создаётся новый период. */
  @IsOptional()
  @IsString()
  id?: string;

  /** Начало периода (включительно); null — с начала учёта. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Дата начала должна быть в формате ГГГГ-ММ-ДД' })
  dateFrom?: string | null;

  /** Конец периода (включительно); null — бессрочно. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Дата окончания должна быть в формате ГГГГ-ММ-ДД' })
  dateTo?: string | null;

  /** Недельный график: { "1".."7": { enabled, startTime, endTime, gracePeriodMinutes } }. */
  @IsObject()
  weeklySchedule: Record<string, unknown>;
}

export class UpdateUserWorkScheduleDto {
  @IsOptional()
  @IsString()
  officeId?: string | null;

  @IsOptional()
  @IsBoolean()
  workDayTrackingEnabled?: boolean;

  /** Полный список периодов индивидуального графика: отсутствующие в списке периоды удаляются. */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WorkDaySchedulePeriodDto)
  workDaySchedulePeriods?: WorkDaySchedulePeriodDto[];
}

export class UpdateOfficeWorkScheduleDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  allowedIps?: string[];

  @IsOptional()
  @IsBoolean()
  skipWorkDayIpCheck?: boolean;

  @IsOptional()
  @IsString()
  @Matches(/^\d{2}:\d{2}$/)
  workDayStartTime?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{2}:\d{2}$/)
  workDayEndTime?: string;

  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  workDaysOfWeek?: number[];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(120)
  gracePeriodMinutes?: number;

  @IsOptional()
  @IsObject()
  workDayWeeklySchedule?: Record<string, unknown>;
}

export class StartWorkDayDto {
  /** Офис, в котором открывают рабочий день (для нумерации договоров и учёта). */
  @IsString()
  @IsNotEmpty({ message: 'Выберите офис для начала рабочего дня' })
  officeId: string;
}

export class StartAbsenceDto {
  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  @IsString()
  comment?: string;
}

export class CloseForgottenWorkDayDto {
  @IsString()
  @Matches(/^\d{2}:\d{2}$/)
  reportedEndTime: string;

  @IsString()
  workDayId: string;
}

export class CreateWorkDayRequestDto {
  @IsIn(['DAY_OFF', 'EARLY_LEAVE', 'LATE_ARRIVAL', 'SICK_LEAVE', 'VACATION_LEAVE'])
  type: 'DAY_OFF' | 'EARLY_LEAVE' | 'LATE_ARRIVAL' | 'SICK_LEAVE' | 'VACATION_LEAVE';

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  requestDate: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Дата окончания должна быть в формате ГГГГ-ММ-ДД' })
  requestDateTo?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{2}:\d{2}$/)
  proposedEndTime?: string;

  @IsOptional()
  @IsString()
  comment?: string;
}

export class ReviewWorkDayRequestDto {
  @IsOptional()
  @IsString()
  reviewComment?: string;
}

export class CreateWorkDayLeaveDto {
  @IsString()
  @IsNotEmpty({ message: 'Выберите сотрудника' })
  userId: string;

  @IsIn(['VACATION', 'SICK'])
  type: 'VACATION' | 'SICK';

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Дата начала должна быть в формате ГГГГ-ММ-ДД' })
  dateFrom: string;

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Дата окончания должна быть в формате ГГГГ-ММ-ДД' })
  dateTo: string;

  @IsOptional()
  @IsString()
  comment?: string;
}

export class CreateWorkDayExcuseDto {
  @IsString()
  @IsNotEmpty({ message: 'Выберите сотрудника' })
  userId: string;

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Дата должна быть в формате ГГГГ-ММ-ДД' })
  workDate: string;

  @IsArray()
  @ArrayNotEmpty({ message: 'Выберите хотя бы одно нарушение' })
  @IsEnum(WorkDayExcuseKind, { each: true })
  kinds: WorkDayExcuseKind[];

  @IsOptional()
  @IsString()
  comment?: string;
}

export class CreateWorkDayHolidayDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Укажите название праздника или оставьте поле пустым' })
  title?: string;

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Дата начала должна быть в формате ГГГГ-ММ-ДД' })
  dateFrom: string;

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Дата окончания должна быть в формате ГГГГ-ММ-ДД' })
  dateTo: string;
}
