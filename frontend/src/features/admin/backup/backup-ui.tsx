'use client';

import { useEffect, useState } from 'react';

import type { DatabaseBackupTarget } from '@/shared/api/backup/admin-backup';

import styles from './DatabaseBackupModal.module.css';

/** Как назвать место сохранения копии: выбранная папка или загрузки браузера. */
export function backupTargetLabel(target: DatabaseBackupTarget | null): string {
  return target ? `папка «${target.directory.name}»` : 'папка загрузок браузера';
}

/** Полоса с известным итогом. */
export function ProgressBar({ value, max, label }: { value: number; max: number; label: string }) {
  const percent = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div
      className={styles.progress}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percent)}
    >
      <div className={styles.progressFill} style={{ width: `${percent}%` }} />
    </div>
  );
}

/** Итоговый размер заранее неизвестен (например, создаётся дамп) — полоса бежит. */
export function IndeterminateProgress({ label }: { label: string }) {
  return (
    <div
      className={`${styles.progress} ${styles.progressIndeterminate}`}
      role="progressbar"
      aria-label={label}
      aria-busy="true"
    />
  );
}

/** Текущее время, обновляемое раз в секунду, пока `running` — для таймера «прошло». */
export function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [running]);
  return now;
}

/** «1 миграция», «2 миграции», «5 миграций». */
export function pluralRu(
  count: number,
  forms: readonly [one: string, few: string, many: string]
): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} ${forms[0]}`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} ${forms[1]}`;
  return `${count} ${forms[2]}`;
}
