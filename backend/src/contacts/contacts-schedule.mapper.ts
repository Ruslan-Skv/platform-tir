import { BadRequestException } from '@nestjs/common';
import { ContactWorkingHoursMode, Prisma } from '@prisma/client';
import { addDaysUtc, findPeriodOn } from '../common/utils/effective-periods.helper';
import { DEFAULT_WORK_DAY_SETTINGS } from '../work-schedule/work-day.constants';
import { OFFICE_WORK_SCHEDULE_SELECT } from '../work-schedule/work-day-schedule.helpers';
import {
  SCHEDULE_NOTES_DAYS,
  closedSalonDay,
  collectScheduleDeviations,
  findNextOpenAt,
  hasWorkingHoursLines,
  isoDate,
  managerWorkDay,
  resolveLinesDay,
  resolveSalonDay,
  salonWeeklySchedule,
  upcomingHolidays,
  weeklyScheduleLines,
  type ManagerWorkDay,
  type SalonDay,
  type SalonManagerSource,
  type ScheduleData,
  type ScheduleEmployee,
  type WorkingHoursLines,
} from './contacts-schedule';
import type {
  ContactHolidayData,
  ContactSalonData,
  ContactSalonManagerData,
  SalonScheduleData,
  TemporaryWorkingHoursData,
  WorkingHoursData,
} from './contacts.types';
import { TemporaryWorkingHoursDto, WorkingHoursDto } from './dto/contacts.dto';

/**
 * Преобразование «записи базы → ответ API» для салонов и их режима работы:
 * чтение строк режима из JSON и запросов, день салона по данным «Рабочих дней».
 * Чистые функции — без обращений к базе (её загружает ContactsScheduleService).
 */

/**
 * Аккаунт сотрудника с графиком: периоды индивидуального графика, график его офиса и признак
 * учёта времени — по нему решается, влияет ли сотрудник на график салона (scheduleManagers)
 */
export const EMPLOYEE_SCHEDULE_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  workDayTrackingEnabled: true,
  workDaySchedulePeriods: true,
  office: { select: OFFICE_WORK_SCHEDULE_SELECT },
} as const;

export const salonInclude = {
  office: { select: { id: true, name: true } },
  managers: {
    orderBy: [{ sortOrder: 'asc' as const }, { name: 'asc' as const }],
    include: { user: { select: EMPLOYEE_SCHEDULE_SELECT } },
  },
};

export type SalonManagerRecord = Prisma.ContactSalonManagerGetPayload<{
  include: { user: { select: typeof EMPLOYEE_SCHEDULE_SELECT } };
}>;
export type SalonRecord = Prisma.ContactSalonGetPayload<{ include: typeof salonInclude }>;
export type OfficeRecord = Prisma.OfficeGetPayload<{ select: typeof OFFICE_WORK_SCHEDULE_SELECT }>;
export type EmployeeRecord = NonNullable<SalonManagerRecord['user']>;

export type StoredTemporaryWorkingHours = Omit<TemporaryWorkingHoursData, 'active'>;

/** Общий режим работы — три строки, как в подвале сайта */
export type GeneralWorkingHours = { weekdays: string; saturday: string; sunday: string };

/** Часовой пояс компании: по нему считается «сегодня» для периодов временного режима */
const COMPANY_TIME_ZONE = 'Europe/Moscow';

/** Общий режим, если блок подвала ещё не создан — те же значения по умолчанию, что у FooterBlock */
export const DEFAULT_GENERAL_WORKING_HOURS: GeneralWorkingHours = {
  weekdays: 'пн-пт: 11-19',
  saturday: 'сб: 12-16',
  sunday: 'вс: выходной',
};

/** Время автозакрытия дня «ЧЧ:ММ» из настроек «Рабочих дней»; без настроек — по умолчанию. */
export function autoCloseTime(settings: { autoCloseHour: number; autoCloseMinute: number } | null) {
  const hour = settings?.autoCloseHour ?? DEFAULT_WORK_DAY_SETTINGS.autoCloseHour;
  const minute = settings?.autoCloseMinute ?? DEFAULT_WORK_DAY_SETTINGS.autoCloseMinute;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export const NO_SCHEDULE_DATA: ScheduleData = {
  settings: {
    defaultGracePeriodMinutes: DEFAULT_WORK_DAY_SETTINGS.defaultGracePeriodMinutes,
    autoCloseTime: autoCloseTime(null),
  },
  holidays: [],
  leaves: [],
  requests: [],
};

/** Фото салона из JSON-списка: только непустые строки без повторов, в том же порядке. */
export function normalizeContactSalonImages(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const urls: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const url = item.trim();
    if (url && !urls.includes(url)) urls.push(url);
  }
  return urls;
}

/** Сегодня в часовом поясе компании, ГГГГ-ММ-ДД (даты периода сравниваются как строки). */
export function todayCompanyDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: COMPANY_TIME_ZONE }).format(now);
}

/** Имя менеджера на сайте: имя сотрудника из аккаунта (без фамилии), иначе — введённое вручную. */
export function managerDisplayName(
  manualName: string | null | undefined,
  employeeFirstName: string | null | undefined,
): string {
  return employeeFirstName?.trim() || manualName?.trim() || '';
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function isoDateText(value: unknown): string | null {
  const date = text(value);
  return date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
}

export function mapWorkingHours(
  dto: Partial<WorkingHoursDto> | null | undefined,
): WorkingHoursData {
  return {
    weekdays: text(dto?.weekdays),
    saturday: text(dto?.saturday),
    sunday: text(dto?.sunday),
  };
}

/**
 * Временные режимы из JSON-списка (база или запрос): у каждой записи — повод, период
 * и строки режима. Совсем пустые записи отбрасываются.
 */
export function normalizeTemporaryWorkingHours(value: unknown): StoredTemporaryWorkingHours[] {
  if (!Array.isArray(value)) return [];
  const result: StoredTemporaryWorkingHours[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const hours = mapWorkingHours(record);
    const title = text(record.title);
    const dateFrom = isoDateText(record.dateFrom);
    const dateTo = isoDateText(record.dateTo);
    const hasAnything =
      title || dateFrom || dateTo || hours.weekdays || hours.saturday || hours.sunday;
    if (!hasAnything) continue;
    result.push({ title, dateFrom, dateTo, ...hours });
  }
  return result;
}

/** Действует ли период в дату `today` (ГГГГ-ММ-ДД): границы включительные, пустая — без ограничения. */
export function isTemporaryWorkingHoursActive(
  hours: Pick<StoredTemporaryWorkingHours, 'dateFrom' | 'dateTo'>,
  today: string,
): boolean {
  return (!hours.dateFrom || hours.dateFrom <= today) && (!hours.dateTo || today <= hours.dateTo);
}

/** Временные режимы из запроса: очистка списка и проверка периодов. */
export function requestedTemporaryWorkingHours(
  value: TemporaryWorkingHoursDto[] | undefined,
): StoredTemporaryWorkingHours[] {
  const list = normalizeTemporaryWorkingHours(value);
  for (const hours of list) {
    if (hours.dateFrom && hours.dateTo && hours.dateFrom > hours.dateTo) {
      throw new BadRequestException(
        'Во временном режиме работы дата начала периода должна быть не позже даты окончания',
      );
    }
  }
  return list;
}

function mapManager(
  m: SalonManagerRecord,
  withEmployee: boolean,
  /** Рабочий день сотрудника — для кружка у имени на сайте; null — кружка не будет */
  workDay: ManagerWorkDay | null,
): ContactSalonManagerData {
  const base = {
    id: m.id,
    name: m.name.trim(),
    displayName: managerDisplayName(m.name, m.user?.firstName),
    phone: m.phone?.trim() || null,
    email: m.email?.trim() || null,
    responsibilities: m.responsibilities?.trim() || null,
    photoUrl: m.photoUrl?.trim() || null,
    sortOrder: m.sortOrder,
    workDay,
  };
  if (!withEmployee) return base;
  return {
    ...base,
    employee: m.user
      ? {
          id: m.user.id,
          firstName: m.user.firstName?.trim() || null,
          lastName: m.user.lastName?.trim() || null,
          officeName: m.user.office?.name ?? null,
          workDayTrackingEnabled: m.user.workDayTrackingEnabled,
        }
      : null,
  };
}

/** Сотрудник как источник графика; без офиса в «Рабочих днях» — по графику офиса салона. */
function employeeSource(user: EmployeeRecord, salonOffice: OfficeRecord | null): ScheduleEmployee {
  return {
    id: user.id,
    user: { workDaySchedulePeriods: user.workDaySchedulePeriods },
    office: user.office ?? salonOffice,
    tracked: user.workDayTrackingEnabled,
  };
}

/** Строки ручного режима — только заполненные (подписи дней уже внутри строк: «пн-пт: 11-19»). */
function manualLinesList(lines: WorkingHoursLines): string[] {
  return [lines.weekdays, lines.saturday, lines.sunday].filter((line): line is string =>
    Boolean(line),
  );
}

/** Строки со значениями общего режима вместо пустых. */
function withGeneralLines(
  lines: WorkingHoursLines,
  general: GeneralWorkingHours,
): WorkingHoursLines {
  return {
    weekdays: lines.weekdays ?? general.weekdays,
    saturday: lines.saturday ?? general.saturday,
    sunday: lines.sunday ?? general.sunday,
  };
}

export type ScheduleContext = {
  /** Сегодня, UTC-полночь */
  today: Date;
  /** Момент ответа: по нему решается, кончился ли рабочий день менеджера по графику */
  now: Date;
  /** Общий режим из подвала — только для публичной выдачи */
  general?: GeneralWorkingHours;
  offices: Map<string, OfficeRecord>;
  data: ScheduleData;
  /** Сотрудники с учётом времени, открывшие сегодняшний рабочий день и ещё не закрывшие его */
  openWorkDayUserIds: Set<string>;
};

/**
 * Салон для ответа API.
 *
 * День салона считается так: особый период на эту дату задаёт день своими строками; иначе
 * праздник закрывает салон (если он не работает в праздники); иначе — обычный режим.
 *
 * OFFICE — обычный режим считается по графикам офиса и менеджеров (contacts-schedule.ts):
 * недельный график салона, статус на сегодня и отступления от графика на ближайшие дни.
 * Считаются менеджеры с включённым учётом времени, а если таких нет — все (scheduleManagers).
 * Если офис не привязан — на сайте общий режим из подвала (в админке — как заполнено вручную).
 *
 * MANUAL — строки, введённые вручную: в публичной выдаче пустые строки заменяются общим
 * режимом из подвала, особый период уточняет их построчно; в админке — как заполнено.
 *
 * У менеджеров с учётом времени — рабочий день на сегодня (managerWorkDay): по нему на сайте
 * кружок у имени залит, пока сотрудник на работе.
 */
export function mapSalon(salon: SalonRecord, ctx: ScheduleContext): ContactSalonData {
  const { today, general, data } = ctx;
  const todayIso = isoDate(today);
  const temporary = normalizeTemporaryWorkingHours(salon.temporaryWorkingHours);
  const stored = mapWorkingHours({
    weekdays: salon.workingHoursWeekdays,
    saturday: salon.workingHoursSaturday,
    sunday: salon.workingHoursSunday,
  });
  const workingHours: WorkingHoursLines = general ? withGeneralLines(stored, general) : stored;
  const sortedManagers = salon.managers
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  // Офис «Рабочих дней» салона: по его графику — менеджеры без своего офиса и график
  // самого салона в режиме OFFICE
  const office = (salon.officeId && ctx.offices.get(salon.officeId)) || null;
  // Рабочий день — только у менеджеров, привязанных к сотрудникам с учётом времени: по нему
  // на сайте кружок у имени (залит, пока день открыт и не кончился по графику)
  const workDayFor = (manager: SalonManagerRecord): ManagerWorkDay | null =>
    manager.user?.workDayTrackingEnabled
      ? managerWorkDay({
          employee: employeeSource(manager.user, office),
          isOpen: ctx.openWorkDayUserIds.has(manager.user.id),
          today,
          now: ctx.now,
          data,
        })
      : null;
  const base = {
    id: salon.id,
    name: salon.name.trim(),
    address: salon.address.trim(),
    phone: salon.phone?.trim() || null,
    images: normalizeContactSalonImages(salon.images),
    workingHoursMode: salon.workingHoursMode,
    office: salon.office,
    workOnHolidays: salon.workOnHolidays,
    sortOrder: salon.sortOrder,
    isPublished: salon.isPublished,
    managers: sortedManagers.map((manager) => mapManager(manager, !general, workDayFor(manager))),
  };

  // Праздники закрывают салон, если для него не настроено иное
  const salonHolidays = salon.workOnHolidays ? [] : data.holidays;
  const holidays: ContactHolidayData[] = upcomingHolidays(salonHolidays, today).map((holiday) => ({
    title: holiday.title,
    dateFrom: isoDate(holiday.dateFrom),
    dateTo: isoDate(holiday.dateTo),
  }));
  // Особый период, действующий в дату
  const periodFor = (date: Date) =>
    temporary.find((hours) => isTemporaryWorkingHoursActive(hours, isoDate(date))) ?? null;

  if (salon.workingHoursMode === ContactWorkingHoursMode.OFFICE) {
    // График салона считается по менеджерам с включённым учётом времени, если такие есть
    // (scheduleManagers — внутри расчёта): остальные на него не влияют
    const managers: SalonManagerSource[] = sortedManagers.map((manager) => ({
      id: manager.id,
      employee: manager.user ? employeeSource(manager.user, office) : null,
    }));
    // Праздники обработаны ниже, в dayFor, — в расчёте по графику их нет
    const syncData: ScheduleData = { ...data, holidays: [] };
    const dayFor = (date: Date): SalonDay | null => {
      // Особый период задаёт день своими строками; пустая строка — закрыто
      const period = periodFor(date);
      if (period) return resolveLinesDay(period, date);
      const holiday = findPeriodOn(salonHolidays, date);
      if (holiday) return closedSalonDay(date, 'holiday', holiday.title);
      return office
        ? resolveSalonDay({ date, office, managers, data: syncData })
        : hasWorkingHoursLines(workingHours)
          ? resolveLinesDay(workingHours, date)
          : null;
    };
    const withTemporary = temporary.map((hours) => ({
      ...hours,
      active: isTemporaryWorkingHoursActive(hours, todayIso),
    }));
    const schedule: SalonScheduleData = office
      ? {
          // График, по которому салон реально работает, — по его менеджерам с учётом времени,
          // а не по офису; в порядке дней недели
          // («пн: выходной · вт-пт: 10:15-17:30 · сб: 12-16 · вс: выходной»)
          weeklyLines: weeklyScheduleLines(
            salonWeeklySchedule({ office, managers, data, date: today }),
            { adjacentOnly: true },
          ),
          // Праздники и дни особых периодов — отдельные примечания, в отклонения не входят
          deviations: collectScheduleDeviations({
            from: today,
            office,
            managers,
            data: syncData,
            isShownSeparately: (date) =>
              findPeriodOn(salonHolidays, date) !== null || periodFor(date) !== null,
          }),
        }
      : { weeklyLines: manualLinesList(workingHours), deviations: [] };
    return {
      ...base,
      workingHours: stored,
      temporaryWorkingHours: shownTemporary(withTemporary, today, Boolean(general)),
      today: dayFor(today),
      nextOpenAt: findNextOpenAt(dayFor, today),
      holidays,
      schedule,
    };
  }

  // Ручной режим: особый период уточняет обычные строки, пустая строка периода — как обычно
  const withTemporary = temporary.map((hours) => ({
    ...hours,
    weekdays: general ? (hours.weekdays ?? workingHours.weekdays) : hours.weekdays,
    saturday: general ? (hours.saturday ?? workingHours.saturday) : hours.saturday,
    sunday: general ? (hours.sunday ?? workingHours.sunday) : hours.sunday,
    active: isTemporaryWorkingHoursActive(hours, todayIso),
  }));
  const dayFor = (date: Date): SalonDay | null => {
    const period = periodFor(date);
    if (period) {
      return resolveLinesDay(
        {
          weekdays: period.weekdays ?? workingHours.weekdays,
          saturday: period.saturday ?? workingHours.saturday,
          sunday: period.sunday ?? workingHours.sunday,
        },
        date,
      );
    }
    const holiday = findPeriodOn(salonHolidays, date);
    if (holiday) return closedSalonDay(date, 'holiday', holiday.title);
    return hasWorkingHoursLines(workingHours) ? resolveLinesDay(workingHours, date) : null;
  };
  return {
    ...base,
    workingHours,
    temporaryWorkingHours: shownTemporary(withTemporary, today, Boolean(general)),
    today: dayFor(today),
    nextOpenAt: findNextOpenAt(dayFor, today),
    holidays,
    schedule: null,
  };
}

/** Публично показываем действующие сегодня и начинающиеся в ближайшие дни периоды; в админке — все. */
function shownTemporary(
  periods: TemporaryWorkingHoursData[],
  today: Date,
  isPublic: boolean,
): TemporaryWorkingHoursData[] {
  if (!isPublic) return periods;
  const until = isoDate(addDaysUtc(today, SCHEDULE_NOTES_DAYS));
  const todayIso = isoDate(today);
  return periods.filter(
    (hours) =>
      hours.active ||
      (hours.dateFrom !== null && hours.dateFrom > todayIso && hours.dateFrom <= until),
  );
}
