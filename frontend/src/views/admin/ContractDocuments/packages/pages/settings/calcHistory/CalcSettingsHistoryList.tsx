'use client';

import panelStyles from '../SettingsPanels.module.css';
import {
  CALC_SETTINGS_STATUS_LABEL,
  type CalcSettingsHistoryRow,
  formatCalcSettingsChangedAt,
} from './calcSettingsHistory';

export type CalcSettingsHistoryGroup = {
  title: string;
  rows: CalcSettingsHistoryRow[];
};

type CalcSettingsHistoryListProps = {
  groups: CalcSettingsHistoryGroup[];
  /** Будущий, ещё не начавшийся период можно отменить. */
  canDelete?: boolean;
  deletingId: string | null;
  onDelete: (periodId: string) => void;
};

/** «История изменений»: с какого момента какие значения действовали и кто их сохранил. */
export function CalcSettingsHistoryList({
  groups,
  canDelete = false,
  deletingId,
  onDelete,
}: CalcSettingsHistoryListProps) {
  const filled = groups.filter((group) => group.rows.length > 0);
  const total = filled.reduce((sum, group) => sum + group.rows.length, 0);
  if (total === 0) return null;

  return (
    <section className={panelStyles.historyBlock} aria-label="История изменений настроек">
      <h4 className={panelStyles.historyTitle}>История изменений ({total})</h4>
      <p className={panelStyles.panelHint}>
        Договор считается по значениям на момент подписания, поэтому прошлые записи не меняются.
        Будущие, ещё не начавшиеся, можно отменить.
      </p>
      {filled.map((group) => (
        <div key={group.title} className={panelStyles.historyGroup}>
          {filled.length > 1 ? (
            <div className={panelStyles.historyGroupTitle}>{group.title}</div>
          ) : null}
          <ul className={panelStyles.historyList}>
            {group.rows.map((row) => (
              <li key={row.id} className={panelStyles.historyItem} data-status={row.status}>
                <span className={panelStyles.historyFrom}>{row.fromLabel}</span>
                <span className={panelStyles.historyValue}>{row.valueText}</span>
                {CALC_SETTINGS_STATUS_LABEL[row.status] ? (
                  <span
                    className={`${panelStyles.historyBadge} ${
                      row.status === 'FUTURE' ? panelStyles.historyBadgeFuture : ''
                    }`.trim()}
                  >
                    {CALC_SETTINGS_STATUS_LABEL[row.status]}
                  </span>
                ) : null}
                <span className={panelStyles.historyMeta}>
                  {formatCalcSettingsChangedAt(row.createdAt) ?? ''}
                </span>
                {canDelete && row.status === 'FUTURE' ? (
                  <button
                    type="button"
                    data-admin-mutation
                    className={panelStyles.historyDeleteBtn}
                    disabled={deletingId !== null}
                    aria-label={`Отменить изменения ${row.fromLabel}`}
                    onClick={() => onDelete(row.id)}
                  >
                    {deletingId === row.id ? '…' : 'Отменить'}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
