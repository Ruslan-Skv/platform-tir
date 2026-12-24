import { Fragment } from 'react';

import type { ContactSalonInfo } from '@/shared/lib/contacts';
import {
  type WorkingHours,
  formatDeviationNote,
  formatHolidayNote,
  formatPeriodDate,
  formatWorkingHoursPeriod,
  getWorkingHoursLines,
} from '@/shared/lib/working-hours';

import styles from './SalonSchedule.module.css';

export type SalonScheduleSalon = Pick<
  ContactSalonInfo,
  'workingHours' | 'temporaryWorkingHours' | 'today' | 'nextOpenAt' | 'holidays' | 'schedule'
>;

/** Что показываем в блоке графика: график салона и примечания к нему. */
export interface SalonScheduleInfo {
  /**
   * Строки графика — «пн: выходной», «вт-пт: 10:15-17:30», «сб: 12-16», «вс: выходной»;
   * на сайте идут через «·». Пусто — графика нет.
   */
  scheduleLines: string[];
  /** Праздники, особые периоды и дни, когда салон работает не по графику — по дате начала */
  notes: string[];
}

/**
 * График салона и примечания к нему — так, как они показываются на сайте: в окошке шапки
 * и на странице «Контакты» одна и та же строка. График — действующий сегодня особый период,
 * а без него — недельный график салона. Примечания — только о предстоящих изменениях
 * (праздник, особый период, закрытие или другие часы в рабочий день); что салон и так
 * закрыт по графику или что происходит сегодня, здесь не повторяется.
 */
export function getSalonScheduleInfo(salon: SalonScheduleSalon): SalonScheduleInfo {
  const periods = salon.temporaryWorkingHours ?? [];
  const periodTitle = (title: string | null | undefined) => title?.trim() || 'Особый режим';
  /** Строки периода одной строкой; в режиме по офису пустые строки периода — салон закрыт */
  const periodLines = (period: WorkingHours) => {
    const lines = getWorkingHoursLines(period);
    return lines.length > 0 ? lines.join(' · ') : 'салон закрыт';
  };

  // Действующий сегодня особый период задаёт график салона; до какой даты — в примечании
  const activePeriod = periods.find((period) => period.active);
  let scheduleLines: string[] = [];
  const notes: Array<{ from: string; text: string }> = [];
  if (activePeriod) {
    const title = periodTitle(activePeriod.title);
    const until = activePeriod.dateTo ? `до ${formatPeriodDate(activePeriod.dateTo, true)}` : null;
    scheduleLines = getWorkingHoursLines(activePeriod);
    if (scheduleLines.length > 0) {
      notes.push({ from: '', text: [title, until].filter(Boolean).join(' — ') });
    } else {
      notes.push({
        from: '',
        text: ['Салон закрыт', until].filter(Boolean).join(' ') + ` — ${title}`,
      });
    }
  } else {
    scheduleLines = salon.schedule?.weeklyLines ?? getWorkingHoursLines(salon.workingHours);
  }

  // Начавшийся праздник — среди примечаний на сегодня, а не на прошедшую дату
  const today = salon.today?.date ?? null;
  notes.push(
    ...(salon.schedule?.deviations ?? []).map((deviation) => ({
      from: deviation.dateFrom,
      text: formatDeviationNote(deviation),
    })),
    ...(salon.holidays ?? []).map((holiday) => ({
      from: today && holiday.dateFrom < today ? today : holiday.dateFrom,
      text: formatHolidayNote(holiday, today),
    })),
    ...periods
      .filter((period) => !period.active)
      .map((period) => {
        const range = formatWorkingHoursPeriod(period);
        return {
          from: period.dateFrom ?? '',
          text: `${[periodTitle(period.title), range].filter(Boolean).join(' · ')}: ${periodLines(period)}`,
        };
      })
  );

  return {
    scheduleLines,
    notes: notes.sort((a, b) => a.from.localeCompare(b.from)).map((note) => note.text),
  };
}

/**
 * Режим работы салона так, как он показан на сайте: «График работы салона: …» одной строкой
 * и блок «Примечание» о предстоящих изменениях. Один компонент — для страницы «Контакты»,
 * окошка в шапке (compact) и предпросмотра в админке; живой статус — в строке названия
 * (SalonOpenStatus). Нечего показать — ничего не выводит.
 */
export function SalonSchedule({
  salon,
  compact = false,
}: {
  salon: SalonScheduleSalon;
  compact?: boolean;
}) {
  const { scheduleLines, notes } = getSalonScheduleInfo(salon);
  if (scheduleLines.length === 0 && notes.length === 0) return null;

  return (
    <div className={compact ? `${styles.schedule} ${styles.compact}` : styles.schedule}>
      {scheduleLines.length > 0 ? (
        <p className={styles.line}>
          <span className={styles.label}>График работы салона:</span>{' '}
          {/* Перенос — только между строками графика: время «10:15-17:30» не рвётся */}
          {scheduleLines.map((line, index) => (
            <Fragment key={index}>
              {index > 0 ? ' · ' : null}
              <span className={styles.noWrap}>{line}</span>
            </Fragment>
          ))}
        </p>
      ) : null}
      {notes.length > 0 ? (
        <div className={styles.notes}>
          <span className={styles.label}>Примечание:</span>
          <ul className={styles.noteList} aria-label="Примечание">
            {notes.map((note, index) => (
              <li key={index}>{note}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
