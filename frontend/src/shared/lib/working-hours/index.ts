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
