'use client';

import { useEffect, useState } from 'react';

import {
  type SalonDay,
  companyDate,
  formatClosedReason,
  formatCompanyClock,
  formatDayLabel,
  formatOpenStatus,
  formatTodayHours,
  getSalonOpenStatus,
} from '@/shared/lib/working-hours';

import styles from './SalonSchedule.module.css';

/** Как часто пересчитываем, сколько осталось до открытия или закрытия. */
const TICK_MS = 30_000;

export interface SalonOpenStatusProps {
  today?: SalonDay | null;
  nextOpenAt?: string | null;
}

/**
 * Живой статус салона: «Открыто · закроется через 2 часа · в 18:00»,
 * «Откроется через 20 минут · в 11:00», «Сегодня закрыто · Праздник: Новый год · откроется завтра в 9:00».
 * Пересчитывается каждые полминуты. Первый рендер — без отсчёта (только часы на сегодня),
 * чтобы разметка на сервере и при гидратации совпала.
 */
export function SalonOpenStatus({ today, nextOpenAt }: SalonOpenStatusProps) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  if (!today) return null;

  if (!now) {
    return (
      <p className={`${styles.status} ${styles.statusNeutral}`}>
        <span className={styles.statusDot} aria-hidden />
        {`Сегодня: ${formatTodayHours(today)}`}
      </p>
    );
  }

  const status = getSalonOpenStatus(today, nextOpenAt, now);
  let text = formatOpenStatus(status, now);
  if (status.state === 'opens_later' && !today.isOpen) {
    const reason = formatClosedReason(today);
    text = `Сегодня закрыто${reason ? ` · ${reason}` : ''} · откроется ${formatDayLabel(
      companyDate(new Date(status.opensAt)),
      now
    )} в ${formatCompanyClock(status.opensAt)}`;
  }
  if (!text) return null;

  const tone =
    status.state === 'open'
      ? styles.statusOpen
      : status.state === 'opens_today'
        ? styles.statusSoon
        : styles.statusClosed;

  return (
    <p className={`${styles.status} ${tone}`} aria-live="off">
      <span className={styles.statusDot} aria-hidden />
      {text}
    </p>
  );
}
