'use client';

import { useEffect, useState } from 'react';

import {
  type SalonDay,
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
  /** Строка салона в окошке шапки: статус наследует размер и вес названия */
  compact?: boolean;
}

/**
 * Живой статус салона — продолжение строки названия после тире:
 * «Салон Гермес — ● сегодня закрыто, откроется завтра в 10:15»,
 * «… — ● сегодня открыто, закроется через 2 часа · в 18:00».
 * День салона не определён — ничего не выводит. Пересчитывается каждые полминуты.
 * Первый рендер — без отсчёта (только часы на сегодня), чтобы разметка на сервере
 * и при гидратации совпала. Неразрывные пробелы не дают тире и точке остаться в конце строки.
 */
export function SalonOpenStatus({ today, nextOpenAt, compact = false }: SalonOpenStatusProps) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  if (!today) return null;

  const status = now ? getSalonOpenStatus(today, nextOpenAt, now) : null;
  const text =
    status && now ? formatOpenStatus(status, now) : `сегодня: ${formatTodayHours(today)}`;
  const tone = !status
    ? ''
    : status.state === 'open'
      ? styles.statusOpen
      : status.state === 'opens_today'
        ? styles.statusSoon
        : styles.statusClosed;

  const className = [styles.status, tone, compact ? styles.statusCompact : '']
    .filter(Boolean)
    .join(' ');

  return (
    <span className={className} aria-live="off">
      {'\u00A0— '}
      <span className={styles.statusDot} aria-hidden />
      {`\u00A0${text}`}
    </span>
  );
}
