import type { ContactSalonInfo } from '@/shared/lib/contacts';
import {
  type ScheduleChange,
  formatDayLabel,
  formatDaysRange,
  formatManagerChange,
  formatWorkingHoursPeriod,
  getWorkingHoursLines,
} from '@/shared/lib/working-hours';

import { SalonOpenStatus } from './SalonOpenStatus';
import styles from './SalonSchedule.module.css';

export type SalonScheduleSalon = Pick<
  ContactSalonInfo,
  | 'managers'
  | 'workingHours'
  | 'temporaryWorkingHours'
  | 'today'
  | 'nextOpenAt'
  | 'holidays'
  | 'schedule'
>;

/**
 * Режим работы салона так, как он показан на сайте: живой статус («откроется через …»),
 * недельный график, особые периоды, праздники, индивидуальные графики менеджеров
 * и отклонения в ближайшие дни. Один компонент — для страницы «Контакты», окошка в шапке
 * (compact) и предпросмотра в админке.
 */
export function SalonSchedule({
  salon,
  compact = false,
}: {
  salon: SalonScheduleSalon;
  compact?: boolean;
}) {
  const now = new Date();
  const managersById = new Map(salon.managers.map((manager) => [manager.id, manager]));
  const managerName = (id: string | null) => {
    const manager = id ? managersById.get(id) : undefined;
    return manager?.displayName || manager?.name || '';
  };
  const changeText = (change: ScheduleChange) => {
    const text = formatManagerChange(change);
    return change.managerId ? `${managerName(change.managerId)} — ${text}` : text;
  };

  const weeklyLines = salon.schedule?.weeklyLines ?? getWorkingHoursLines(salon.workingHours);
  const periods = salon.temporaryWorkingHours ?? [];
  const holidays = salon.holidays ?? [];
  const employees = salon.schedule?.employees ?? [];
  const changes = salon.schedule?.changes ?? [];
  const todayChanges = changes.filter((change) => change.date === salon.today?.date);
  const nextHoliday = holidays[0];
  // Действующий особый период — и в компактном виде: обычный график с пометкой «Обычно»
  const activePeriod = periods.find((period) => period.active);
  const activePeriodLines = activePeriod ? getWorkingHoursLines(activePeriod) : [];
  const activePeriodRange = activePeriod ? formatWorkingHoursPeriod(activePeriod) : '';

  if (compact) {
    return (
      <div className={styles.compact}>
        <SalonOpenStatus today={salon.today} nextOpenAt={salon.nextOpenAt} />
        {weeklyLines.length > 0 ? (
          <p className={styles.compactLine}>
            {activePeriod ? <span className={styles.usualLabel}>Обычно: </span> : null}
            {weeklyLines.join(' · ')}
          </p>
        ) : null}
        {activePeriod ? (
          <p className={styles.compactPeriod}>
            {activePeriod.title?.trim() || 'Особый режим'}
            {activePeriodRange ? ` · ${activePeriodRange}` : ''}:{' '}
            {activePeriodLines.length > 0 ? activePeriodLines.join(' · ') : 'салон закрыт'}
          </p>
        ) : null}
        {employees.map((employee) => (
          <p key={employee.managerId} className={styles.compactLine}>
            <span className={styles.manager}>{managerName(employee.managerId)}</span>:{' '}
            {employee.lines.join(' · ')}
          </p>
        ))}
        {todayChanges.length > 0 ? (
          <p className={styles.compactNote}>
            Сегодня: {todayChanges.map((change) => changeText(change)).join(', ')}
          </p>
        ) : null}
        {nextHoliday ? (
          <p className={styles.compactNote}>
            Закрыто {formatDaysRange(nextHoliday.dateFrom, nextHoliday.dateTo)}
            {nextHoliday.title ? ` — ${nextHoliday.title}` : ''}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className={styles.schedule}>
      <SalonOpenStatus today={salon.today} nextOpenAt={salon.nextOpenAt} />

      {weeklyLines.length > 0 ? (
        <ul className={styles.lines} aria-label="График по дням недели">
          {weeklyLines.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ul>
      ) : null}

      {periods.map((period, index) => {
        const periodLines = getWorkingHoursLines(period);
        const title = period.title?.trim() || 'Особый режим';
        const range = formatWorkingHoursPeriod(period);
        return (
          <div key={index} className={period.active ? styles.period : styles.periodUpcoming}>
            <p className={styles.periodTitle}>
              {title}
              {range ? ` · ${range}` : ''}
            </p>
            {periodLines.length > 0 ? (
              <ul className={styles.lines}>
                {periodLines.map((line, lineIndex) => (
                  <li key={lineIndex}>{line}</li>
                ))}
              </ul>
            ) : (
              <p className={styles.periodClosed}>Салон закрыт</p>
            )}
          </div>
        );
      })}

      {holidays.length > 0 ? (
        <div className={styles.section}>
          <p className={styles.subTitle}>Праздничные дни — салон закрыт</p>
          <ul className={styles.lines}>
            {holidays.map((holiday, index) => (
              <li key={index}>
                {formatDaysRange(holiday.dateFrom, holiday.dateTo)}
                {holiday.title ? ` — ${holiday.title}` : ''}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {employees.length > 0 ? (
        <div className={styles.section}>
          <p className={styles.subTitle}>Индивидуальный график менеджеров</p>
          <ul className={styles.lines}>
            {employees.map((employee) => (
              <li key={employee.managerId}>
                <span className={styles.manager}>{managerName(employee.managerId)}</span>:{' '}
                {employee.lines.join(' · ')}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {changes.length > 0 ? (
        <div className={styles.section}>
          <p className={styles.subTitle}>Ближайшие изменения</p>
          <ul className={styles.lines}>
            {changes.map((change, index) => (
              <li key={index}>
                <span className={styles.day}>{formatDayLabel(change.date, now)}</span>
                {change.managerId ? ' — ' : ': '}
                {changeText(change)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
