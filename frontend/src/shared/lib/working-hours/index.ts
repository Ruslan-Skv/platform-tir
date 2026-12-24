import {
  type EffectivePeriod,
  addDaysIso,
  formatIsoDateRu,
  toUtcDate,
} from '@/shared/lib/effective-periods';

/**
 * Режим работы — тремя строками, как в подвале сайта. null — строка не заполнена: на сайте
 * вместо неё показывается та же строка общего режима из подвала (у строки временного
 * режима — строка стандартного режима салона).
 */
export interface WorkingHours {
  weekdays: string | null;
  saturday: string | null;
  sunday: string | null;
}

/**
 * Временный режим работы на период (отпуск, праздники). Границы периода — «ГГГГ-ММ-ДД»,
 * обе включительны; null — без ограничения с этой стороны. Пока период действует, на сайте
 * он показан вместо недельного графика салона, а до начала — в примечании к графику.
 */
export interface TemporaryWorkingHours extends WorkingHours, EffectivePeriod {
  /** Повод: «Отпуск», «Праздничные дни» */
  title: string | null;
  /** Действует ли период сегодня — считает бэкенд в часовом поясе компании */
  active?: boolean;
}

export type WorkingHoursInput = {
  weekdays?: string | null;
  saturday?: string | null;
  sunday?: string | null;
};

export type TemporaryWorkingHoursInput = WorkingHoursInput & {
  title?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
};

/** На сколько дней вперёд сайт показывает примечания к графику: праздники, особые периоды и отклонения от него. */
export const SCHEDULE_NOTES_DAYS = 10;

/**
 * Особые периоды, которые сайт показывает рядом с графиком: действующий сегодня и начинающиеся
 * в ближайшие SCHEDULE_NOTES_DAYS дней. Публичный API присылает уже отобранное — так же
 * отбираются периоды для предпросмотра в админке.
 */
export function shownTemporaryWorkingHours<T extends { active?: boolean; dateFrom: string | null }>(
  periods: T[],
  /** Сегодня, «ГГГГ-ММ-ДД» */
  today: string
): T[] {
  const until = addDaysIso(today, SCHEDULE_NOTES_DAYS);
  return periods.filter(
    (period) =>
      period.active ||
      (period.dateFrom !== null && period.dateFrom > today && period.dateFrom <= until)
  );
}

/** Строки режима для показа — только заполненные, в порядке пн-пт, сб, вс. */
export function getWorkingHoursLines(hours: WorkingHours | null | undefined): string[] {
  if (!hours) return [];
  return [hours.weekdays, hours.saturday, hours.sunday].filter((line): line is string =>
    Boolean(line)
  );
}

/** Строки режима через «·» — компактный показ в окошке шапки и списках админки. */
export function formatWorkingHours(hours: WorkingHours | null | undefined): string {
  return getWorkingHoursLines(hours).join(' · ');
}

// День и месяц — из Intl: месяц в родительном падеже («1 июня»)
const PERIOD_DAY_MONTH = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  // Часовой пояс UTC: дата периода разбирается как UTC-полночь, иначе день сдвинется
  // в часовом поясе к западу от Гринвича
  timeZone: 'UTC',
});

function parseIsoDate(iso: string): Date | null {
  const date = toUtcDate(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** «1 июня», с годом — «1 июня 2027»; неразобранная дата — как есть, ДД.ММ.ГГГГ. */
export function formatPeriodDate(iso: string, withYear: boolean): string {
  const date = parseIsoDate(iso);
  if (!date) return formatIsoDateRu(iso);
  const dayMonth = PERIOD_DAY_MONTH.format(date);
  // Год — числом из даты: формат Intl для года зависит от версии ICU («2027» или «2027 г.»)
  return withYear ? `${dayMonth} ${date.getUTCFullYear()}` : dayMonth;
}

/**
 * Период по-русски: «15 июня 2027» (один день), «с 1 по 8 июня 2027»,
 * «с 20 июня по 15 июля 2027», «с 20 декабря 2026 по 10 января 2027», «с 1 июня 2027»,
 * «до 8 июня 2027 включительно». Без границ — пустая строка.
 */
export function formatWorkingHoursPeriod(period: EffectivePeriod): string {
  const { dateFrom, dateTo } = period;
  if (!dateFrom) {
    return dateTo ? `до ${formatPeriodDate(dateTo, true)} включительно` : '';
  }
  if (!dateTo) {
    return `с ${formatPeriodDate(dateFrom, true)}`;
  }

  const from = parseIsoDate(dateFrom);
  const to = parseIsoDate(dateTo);
  const parsed = from && to;
  if (parsed && dateFrom === dateTo) {
    return formatPeriodDate(dateTo, true);
  }
  // Один год — у конца; один месяц — ещё и день у конца («с 1 по 8 июня 2027»)
  if (parsed && from.getUTCFullYear() === to.getUTCFullYear()) {
    if (from.getUTCMonth() === to.getUTCMonth()) {
      return `с ${from.getUTCDate()} по ${formatPeriodDate(dateTo, true)}`;
    }
    return `с ${formatPeriodDate(dateFrom, false)} по ${formatPeriodDate(dateTo, true)}`;
  }
  return `с ${formatPeriodDate(dateFrom, true)} по ${formatPeriodDate(dateTo, true)}`;
}

/** Диапазон дней — «1 июня», «1–8 июня», «20 декабря – 8 января» (без года и «с … по …»). */
export function formatDaysRange(dateFrom: string, dateTo: string): string {
  if (dateFrom === dateTo) return formatPeriodDate(dateTo, false);
  const from = parseIsoDate(dateFrom);
  const to = parseIsoDate(dateTo);
  const sameMonth =
    from &&
    to &&
    from.getUTCFullYear() === to.getUTCFullYear() &&
    from.getUTCMonth() === to.getUTCMonth();
  if (from && sameMonth) {
    return `${from.getUTCDate()}–${formatPeriodDate(dateTo, false)}`;
  }
  return `${formatPeriodDate(dateFrom, false)} – ${formatPeriodDate(dateTo, false)}`;
}

/**
 * Примечание о празднике: «31 декабря – 10 января салон закрыт — Новый год!». Начавшийся
 * праздник — «до 10 января салон закрыт — …», заканчивающийся сегодня — «сегодня салон закрыт».
 */
export function formatHolidayNote(holiday: SalonHoliday, today?: string | null): string {
  const { dateFrom, dateTo, title } = holiday;
  let days = formatDaysRange(dateFrom, dateTo);
  // Праздник уже идёт: прошедшие дни не называем
  if (today && dateTo === today) {
    days = 'сегодня';
  } else if (today && dateFrom < today) {
    days = `до ${formatPeriodDate(dateTo, false)}`;
  }
  return `${days} салон закрыт${title ? ` — ${title}` : ''}`;
}

/**
 * Примечание об отступлении от графика: «24–30 декабря салон закрыт — отпуск»,
 * «25 декабря салон работает с 13:00 до 15:00».
 */
export function formatDeviationNote(deviation: ScheduleDeviation): string {
  const days = formatDaysRange(deviation.dateFrom, deviation.dateTo);
  if (deviation.kind === 'hours') {
    return `${days} салон работает с\u00A0${shortClock(deviation.startTime)} до\u00A0${shortClock(
      deviation.endTime
    )}`;
  }
  const reason =
    deviation.closedKind === 'vacation'
      ? 'отпуск'
      : deviation.closedKind === 'sick'
        ? 'больничный'
        : 'у менеджеров выходной';
  return `${days} салон закрыт — ${reason}`;
}

/** Как задаётся режим салона: по графику офиса и менеджеров («Рабочие дни») или вручную. */
export type SalonWorkingHoursMode = 'OFFICE' | 'MANUAL';

/** Почему менеджер (или салон) не работает. */
export type DayOffKind = 'day_off' | 'approved_day_off' | 'holiday' | 'sick' | 'vacation';

/** День менеджера — с учётом его графика и согласованных заявок. */
export interface SalonManagerDay {
  managerId: string;
  /**
   * null — менеджер не привязан к сотруднику; считается работающим по графику офиса, когда
   * менеджеров с учётом времени в салоне нет
   */
  employeeId: string | null;
  isWorking: boolean;
  offKind: DayOffKind | null;
  /** «ЧЧ:ММ»; null — не работает */
  startTime: string | null;
  endTime: string | null;
  /** Согласован поздний выход */
  late: boolean;
  /** Согласован ранний уход */
  earlyLeave: boolean;
}

/** День салона: работает ли, с какого и по какое время. */
export interface SalonDay {
  /** «ГГГГ-ММ-ДД» */
  date: string;
  isOpen: boolean;
  /** ISO-моменты открытия и закрытия */
  opensAt: string | null;
  closesAt: string | null;
  closedKind: DayOffKind | 'mixed' | null;
  holidayTitle: string | null;
  managers: SalonManagerDay[];
}

/**
 * Отступление от недельного графика салона в ближайшие дни — диапазон дней с одним отступлением.
 */
export type ScheduleDeviation =
  /** В рабочий по графику день салон закрыт */
  | {
      kind: 'closed';
      closedKind: Exclude<DayOffKind, 'holiday'> | 'mixed';
      /** «ГГГГ-ММ-ДД», включительно */
      dateFrom: string;
      dateTo: string;
    }
  /** Салон открыт позже или закрывается раньше, чем по графику */
  | {
      kind: 'hours';
      /** «ЧЧ:ММ» */
      startTime: string;
      endTime: string;
      dateFrom: string;
      dateTo: string;
    };

/** Режим салона по данным «Рабочих дней» (когда workingHoursMode = OFFICE). */
export interface SalonSchedule {
  /**
   * Недельный график, по которому салон реально работает, — по графикам его менеджеров
   * с включённым учётом времени: «пн: выходной», «вт-пт: 10:15-17:30», «сб: 12-16»
   */
  weeklyLines: string[];
  /** Завтра и ближайшие 10 дней, когда салон закрыт или работает с другими часами */
  deviations?: ScheduleDeviation[];
}

/** Праздник — в эти дни салоны закрыты. */
export interface SalonHoliday {
  title: string | null;
  dateFrom: string;
  dateTo: string;
}

// --- Статус «откроется / закроется через …» ---

const COMPANY_TIME_ZONE = 'Europe/Moscow';

const COMPANY_DATE_PARTS = new Intl.DateTimeFormat('en-CA', {
  timeZone: COMPANY_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const COMPANY_CLOCK = new Intl.DateTimeFormat('ru-RU', {
  timeZone: COMPANY_TIME_ZONE,
  hour: 'numeric',
  minute: '2-digit',
});

/** Дата момента в часовом поясе компании — «ГГГГ-ММ-ДД» (в нём считаются дни режима). */
export function companyDate(date: Date): string {
  const parts = COMPANY_DATE_PARTS.formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Время момента в часовом поясе компании — «9:00». */
export function formatCompanyClock(iso: string): string {
  return COMPANY_CLOCK.format(new Date(iso));
}

/** Часы салона на сегодня одной строкой: «9:00–18:00», «закрыто»; день не определён — null. */
export function formatTodayHours(today: SalonDay | null | undefined): string | null {
  if (!today) return null;
  if (!today.isOpen || !today.opensAt || !today.closesAt) return 'закрыто';
  return `${formatCompanyClock(today.opensAt)}–${formatCompanyClock(today.closesAt)}`;
}

const WEEKDAY_ACCUSATIVE = [
  'в понедельник',
  'во вторник',
  'в среду',
  'в четверг',
  'в пятницу',
  'в субботу',
  'в воскресенье',
];

/** «сегодня», «завтра», «в четверг»; дальше недели — «25 декабря». */
export function formatDayLabel(isoDate: string, now: Date): string {
  const date = toUtcDate(isoDate);
  const dayDiff = Math.round((date.getTime() - toUtcDate(companyDate(now)).getTime()) / 86_400_000);
  if (dayDiff === 0) return 'сегодня';
  if (dayDiff === 1) return 'завтра';
  if (dayDiff > 1 && dayDiff < 7) return WEEKDAY_ACCUSATIVE[(date.getUTCDay() + 6) % 7]!;
  return formatPeriodDate(isoDate, false);
}

function plural(count: number, one: string, few: string, many: string): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} ${one}`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} ${few}`;
  return `${count} ${many}`;
}

/**
 * Сколько осталось до момента: «3 дня», «2 часа 15 минут», «20 минут», «меньше минуты»
 * (в том числе если момент уже наступил — в минус не уходим).
 */
export function formatTimeUntil(target: string, now: Date): string {
  const minutes = Math.round((new Date(target).getTime() - now.getTime()) / 60_000);
  if (minutes < 1) return 'меньше минуты';
  const days = Math.floor(minutes / 1440);
  if (days >= 1) return plural(days, 'день', 'дня', 'дней');
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) return plural(mins, 'минута', 'минуты', 'минут');
  const hoursText = plural(hours, 'час', 'часа', 'часов');
  return mins ? `${hoursText} ${plural(mins, 'минута', 'минуты', 'минут')}` : hoursText;
}

export type SalonOpenStatus =
  /** Сегодня ещё не открылся */
  | { state: 'opens_today'; opensAt: string }
  | { state: 'open'; closesAt: string }
  /** Закрыт до следующего открытия (после закрытия или в нерабочий день) */
  | { state: 'opens_later'; opensAt: string }
  /** Закрыт, а когда откроется — неизвестно: закрыт дольше двух недель */
  | { state: 'closed' }
  /** День салона не определить (строка ручного режима вроде «по записи») */
  | { state: 'unknown' };

export function getSalonOpenStatus(
  today: SalonDay | null | undefined,
  nextOpenAt: string | null | undefined,
  now: Date
): SalonOpenStatus {
  if (!today) return { state: 'unknown' };
  const closedToday: SalonOpenStatus = nextOpenAt
    ? { state: 'opens_later', opensAt: nextOpenAt }
    : { state: 'closed' };
  if (!today.isOpen) return closedToday;
  const time = now.getTime();
  if (today.opensAt && time < new Date(today.opensAt).getTime()) {
    return { state: 'opens_today', opensAt: today.opensAt };
  }
  if (today.closesAt && time < new Date(today.closesAt).getTime()) {
    return { state: 'open', closesAt: today.closesAt };
  }
  return closedToday;
}

/** Почему салон сегодня закрыт: «Праздник: Новый год», «Выходной», «У менеджеров выходной» — для админки. */
export function formatClosedReason(today: SalonDay | null | undefined): string | null {
  if (!today || today.isOpen) return null;
  switch (today.closedKind) {
    case 'holiday':
      return today.holidayTitle ? `Праздник: ${today.holidayTitle}` : 'Праздничный день';
    case 'day_off':
      return 'Выходной';
    case 'sick':
      return 'Менеджеры на больничном';
    case 'vacation':
      return 'У менеджеров отпуск';
    default:
      return 'У менеджеров выходной';
  }
}

/** «через 2 часа», «через 20 минут»; до момента меньше минуты — «через минуту». */
function through(target: string, now: Date): string {
  const until = formatTimeUntil(target, now);
  return `через ${until === 'меньше минуты' ? 'минуту' : until}`;
}

/**
 * Живой статус салона — продолжение строки названия: «Салон Гермес — сегодня закрыто,
 * откроется завтра в 10:15», «… — сегодня открыто, закроется через 2 часа · в 18:00»,
 * «… — сегодня откроется через 20 минут · в 11:00». null — статус не определить.
 * Время не отрывается от предлога: перед ним неразрывный пробел.
 */
export function formatOpenStatus(status: SalonOpenStatus, now: Date): string | null {
  switch (status.state) {
    case 'opens_today':
      return `сегодня откроется ${through(status.opensAt, now)} · в\u00A0${formatCompanyClock(status.opensAt)}`;
    case 'open':
      return `сегодня открыто, закроется ${through(status.closesAt, now)} · в\u00A0${formatCompanyClock(status.closesAt)}`;
    case 'opens_later':
      return `сегодня закрыто, откроется ${formatDayLabel(companyDate(new Date(status.opensAt)), now)} в\u00A0${formatCompanyClock(status.opensAt)}`;
    case 'closed':
      return 'сегодня закрыто';
    default:
      return null;
  }
}

/** «9:00» из «09:00» графика — как в строках режима. */
function shortClock(time: string): string {
  return String(parseInt(time, 10)) + time.slice(2);
}
