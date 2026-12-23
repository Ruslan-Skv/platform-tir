import { type EffectivePeriod, formatIsoDateRu, toUtcDate } from '@/shared/lib/effective-periods';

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
 * показываются и он, и стандартный режим салона.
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
function periodDate(iso: string, withYear: boolean): string {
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
    return dateTo ? `до ${periodDate(dateTo, true)} включительно` : '';
  }
  if (!dateTo) {
    return `с ${periodDate(dateFrom, true)}`;
  }

  const from = parseIsoDate(dateFrom);
  const to = parseIsoDate(dateTo);
  const parsed = from && to;
  if (parsed && dateFrom === dateTo) {
    return periodDate(dateTo, true);
  }
  // Один год — у конца; один месяц — ещё и день у конца («с 1 по 8 июня 2027»)
  if (parsed && from.getUTCFullYear() === to.getUTCFullYear()) {
    if (from.getUTCMonth() === to.getUTCMonth()) {
      return `с ${from.getUTCDate()} по ${periodDate(dateTo, true)}`;
    }
    return `с ${periodDate(dateFrom, false)} по ${periodDate(dateTo, true)}`;
  }
  return `с ${periodDate(dateFrom, true)} по ${periodDate(dateTo, true)}`;
}

/** Диапазон дней — «1 июня», «1–8 июня», «20 декабря – 8 января» (без года и «с … по …»). */
export function formatDaysRange(dateFrom: string, dateTo: string): string {
  if (dateFrom === dateTo) return periodDate(dateTo, false);
  const from = parseIsoDate(dateFrom);
  const to = parseIsoDate(dateTo);
  const sameMonth =
    from &&
    to &&
    from.getUTCFullYear() === to.getUTCFullYear() &&
    from.getUTCMonth() === to.getUTCMonth();
  if (from && sameMonth) {
    return `${from.getUTCDate()}–${periodDate(dateTo, false)}`;
  }
  return `${periodDate(dateFrom, false)} – ${periodDate(dateTo, false)}`;
}

/** Как задаётся режим салона: по графику офиса и менеджеров («Рабочие дни») или вручную. */
export type SalonWorkingHoursMode = 'OFFICE' | 'MANUAL';

/** Почему менеджер (или салон) не работает. */
export type DayOffKind = 'day_off' | 'approved_day_off' | 'holiday' | 'sick' | 'vacation';

/** День менеджера — с учётом его графика и согласованных заявок. */
export interface SalonManagerDay {
  managerId: string;
  /** null — менеджер не привязан к сотруднику: считается, что он работает по графику офиса */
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

export type ScheduleChangeKind = 'late' | 'early_leave' | DayOffKind | 'closed';

/** Отклонение от графика в ближайшие дни — по менеджеру или по всему салону. */
export interface ScheduleChange {
  /** «ГГГГ-ММ-ДД» */
  date: string;
  /** null — относится ко всему салону */
  managerId: string | null;
  kind: ScheduleChangeKind;
  /** late — время прихода */
  startTime: string | null;
  /** early_leave — время ухода */
  endTime: string | null;
}

/** Режим салона по данным «Рабочих дней» (когда workingHoursMode = OFFICE). */
export interface SalonSchedule {
  /** Недельный график салона: «пн-пт: 9-18», «сб-вс: выходной» */
  weeklyLines: string[];
  /** Менеджеры, у которых сегодня действует индивидуальный график */
  employees: Array<{ managerId: string; lines: string[] }>;
  changes: ScheduleChange[];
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
  return periodDate(isoDate, false);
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
  /** По строкам ручного режима не определить */
  | { state: 'unknown' };

export function getSalonOpenStatus(
  today: SalonDay | null | undefined,
  nextOpenAt: string | null | undefined,
  now: Date
): SalonOpenStatus {
  if (!today?.isOpen) {
    return nextOpenAt ? { state: 'opens_later', opensAt: nextOpenAt } : { state: 'unknown' };
  }
  const time = now.getTime();
  if (today.opensAt && time < new Date(today.opensAt).getTime()) {
    return { state: 'opens_today', opensAt: today.opensAt };
  }
  if (today.closesAt && time < new Date(today.closesAt).getTime()) {
    return { state: 'open', closesAt: today.closesAt };
  }
  return nextOpenAt ? { state: 'opens_later', opensAt: nextOpenAt } : { state: 'unknown' };
}

/** Почему салон сегодня закрыт: «Праздник: Новый год», «Выходной», «У менеджеров выходной». */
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
 * Статус салона одной строкой: «Открыто · закроется через 2 часа · в 18:00»,
 * «Откроется через 20 минут · в 11:00», «Закрыто · откроется завтра в 9:00».
 * null — статус не определить.
 */
export function formatOpenStatus(status: SalonOpenStatus, now: Date): string | null {
  switch (status.state) {
    case 'opens_today':
      return `Откроется ${through(status.opensAt, now)} · в ${formatCompanyClock(status.opensAt)}`;
    case 'open':
      return `Открыто · закроется ${through(status.closesAt, now)} · в ${formatCompanyClock(status.closesAt)}`;
    case 'opens_later':
      return `Закрыто · откроется ${formatDayLabel(companyDate(new Date(status.opensAt)), now)} в ${formatCompanyClock(status.opensAt)}`;
    default:
      return null;
  }
}

/** «9:00» из «09:00» графика — как в строках режима. */
function shortClock(time: string): string {
  return String(parseInt(time, 10)) + time.slice(2);
}

/** Отклонение менеджера от графика: «с 13:00 (поздний выход)», «выходной (плавающий)», «отпуск». */
export function formatManagerChange(change: ScheduleChange): string {
  switch (change.kind) {
    case 'late':
      return `с ${shortClock(change.startTime ?? '0:00')} (поздний выход)`;
    case 'early_leave':
      return `до ${shortClock(change.endTime ?? '0:00')} (ранний уход)`;
    case 'approved_day_off':
      return 'выходной (плавающий)';
    case 'day_off':
      return 'выходной по графику';
    case 'sick':
      return 'больничный';
    case 'vacation':
      return 'отпуск';
    default:
      return 'салон закрыт — у всех менеджеров выходной';
  }
}
