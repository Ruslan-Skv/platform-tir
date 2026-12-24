'use client';

import { useEffect, useState } from 'react';

import { getProjectStats } from '@/shared/api/admin-dashboard';

import styles from './ProjectLinesOfCodeBadge.module.css';

const numberFormat = new Intl.NumberFormat('ru-RU');

/** Строки кода проекта рядом с заголовком дашборда; запрашивается и показывается только суперадмину (см. Dashboard). */
export function ProjectLinesOfCodeBadge() {
  // undefined — ещё считаем (локально это занимает несколько секунд), null — посчитать не удалось
  const [linesOfCode, setLinesOfCode] = useState<number | null>();

  useEffect(() => {
    let cancelled = false;
    // Индикатор служебный: ошибка запроса не должна мешать дашборду
    getProjectStats()
      .then((stats) => {
        if (!cancelled) setLinesOfCode(stats.linesOfCode);
      })
      .catch(() => {
        if (!cancelled) setLinesOfCode(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (linesOfCode === null) return null;

  const loading = linesOfCode === undefined;

  return (
    <span
      className={styles.badge}
      title="Строки кода всего проекта (backend + frontend) по данным cloc — без комментариев и пустых строк"
      aria-busy={loading}
    >
      <span className={styles.label}>Строк кода</span>
      <span className={styles.value}>{loading ? '…' : numberFormat.format(linesOfCode)}</span>
    </span>
  );
}
