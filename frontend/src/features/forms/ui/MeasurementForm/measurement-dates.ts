/** Вариант даты замера в форме записи: пилюля с днём недели и числом. */
export interface MeasurementDate {
  /** YYYY-MM-DD — в таком виде дата уходит в заявку */
  value: string;
  /** «сегодня», «завтра» или сокращённый день недели («ср») */
  weekday: string;
  day: number;
  month: string;
  /** Месяц показываем в пилюле: в первой и там, где он сменился (ряд перешёл границу месяца) */
  showMonth: boolean;
  /** Полное название для скринридера: «сегодня, среда, 16 декабря» */
  longLabel: string;
}

const WEEKDAYS_SHORT = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const MONTHS_SHORT = [
  'янв',
  'фев',
  'мар',
  'апр',
  'май',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
];

const LONG_DATE_FORMAT = new Intl.DateTimeFormat('ru-RU', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

/** Сколько дней показываем на выбор — сегодня и ещё шесть */
export const MEASUREMENT_DAYS = 7;

const pad = (value: number) => String(value).padStart(2, '0');

/** «сегодня», «завтра» — в первых двух пилюлях вместо дня недели */
const dayLabel = (offset: number, weekday: string) =>
  offset === 0 ? 'сегодня' : offset === 1 ? 'завтра' : weekday;

/**
 * Даты замера на выбор: семь дней начиная с сегодняшнего, выходные тоже.
 * Считаем по местному времени посетителя — значение и день недели из одной даты
 * (toISOString дал бы UTC: до трёх ночи в Москве дата уезжала на день назад).
 */
export function getMeasurementDates(now: Date = new Date()): MeasurementDate[] {
  const dates: MeasurementDate[] = [];
  let previous: Date | null = null;

  for (let offset = 0; offset < MEASUREMENT_DAYS; offset++) {
    const date = new Date(now);
    date.setDate(now.getDate() + offset);

    const weekday = WEEKDAYS_SHORT[date.getDay()];
    const named = offset === 0 || offset === 1 ? `${dayLabel(offset, weekday)}, ` : '';
    dates.push({
      value: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
      weekday: dayLabel(offset, weekday),
      day: date.getDate(),
      month: MONTHS_SHORT[date.getMonth()],
      showMonth: offset === 0 || date.getMonth() !== previous?.getMonth(),
      longLabel: `${named}${LONG_DATE_FORMAT.format(date)}`,
    });

    previous = date;
  }

  return dates;
}
