'use client';

import { type ReactNode } from 'react';

import {
  type EffectivePeriod,
  describePeriodRange,
  getPeriodStatus,
} from '@/shared/lib/effective-periods';

import styles from './EffectivePeriods.module.css';

const STATUS_LABELS = { current: 'действует', past: 'истёк', future: 'будущий' } as const;
const STATUS_CLASS = {
  current: styles.badgeCurrent,
  past: '',
  future: '',
} as const;

type Props<T extends EffectivePeriod & { id?: string }> = {
  periods: T[];
  todayIso: string;
  /** Значение периода: ставка, оклад, набор полей. */
  renderValue: (period: T) => ReactNode;
  onEdit?: (period: T) => void;
  onDelete?: (period: T) => void;
  /** Непрерывная шкала: единственный период удалить нельзя. */
  continuous?: boolean;
  busy?: boolean;
  emptyText?: string;
  editLabel?: string;
};

/** Список периодов действия: границы, статус («действует» / «истёк» / «будущий»), значение, действия. */
export function EffectivePeriodsList<T extends EffectivePeriod & { id?: string }>({
  periods,
  todayIso,
  renderValue,
  onEdit,
  onDelete,
  continuous = false,
  busy = false,
  emptyText = 'Периодов нет',
  editLabel = 'Изменить',
}: Props<T>) {
  if (periods.length === 0) return <p className={styles.empty}>{emptyText}</p>;

  return (
    <ul className={styles.list}>
      {periods.map((period, index) => {
        const status = getPeriodStatus(period, todayIso);
        const removable = onDelete !== undefined && !(continuous && periods.length <= 1);
        return (
          <li
            key={period.id ?? `new-${index}`}
            className={`${styles.item}${status === 'current' ? ` ${styles.itemCurrent}` : ''}${
              status === 'past' ? ` ${styles.itemPast}` : ''
            }`}
          >
            <div className={styles.itemMain}>
              <span className={styles.itemDates}>
                {describePeriodRange(period)}
                <span className={`${styles.badge} ${STATUS_CLASS[status]}`}>
                  {STATUS_LABELS[status]}
                </span>
              </span>
              <span className={styles.itemValue}>{renderValue(period)}</span>
            </div>
            {onEdit || removable ? (
              <span className={styles.itemActions}>
                {onEdit ? (
                  <button
                    type="button"
                    className={styles.actionButton}
                    disabled={busy}
                    onClick={() => onEdit(period)}
                  >
                    {editLabel}
                  </button>
                ) : null}
                {removable ? (
                  <button
                    type="button"
                    data-admin-mutation
                    className={`${styles.actionButton} ${styles.actionButtonDanger}`}
                    disabled={busy}
                    onClick={() => onDelete?.(period)}
                    title="Удалить период"
                  >
                    Удалить
                  </button>
                ) : null}
              </span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
