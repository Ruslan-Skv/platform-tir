'use client';

import { useState } from 'react';

import type { SalaryAssignmentPeriod } from '@/shared/api/accounting/admin-salary';
import type { CrmUser } from '@/shared/api/admin-crm';
import { findPeriodOn } from '@/shared/lib/effective-periods';

import styles from './SalaryPage.module.css';
import type { AssignmentTargetWithPeriods } from './hooks/useSalarySettings';
import { EffectivePeriodsList } from './periods/EffectivePeriodsList';

type Props = {
  /** Назначение: вид, направление (для ведущего направления) и его периоды из настроек. */
  target: AssignmentTargetWithPeriods;
  /** Подпись поля: «ВС — Окна», «Бригадир». */
  label: string;
  users: CrmUser[];
  todayIso: string;
  busy: boolean;
  /** Выбор сотрудника в списке → модалка «применить с даты» (сама модалка — в представлении). */
  onPick: (userId: string) => void;
  onEditPeriod: (period: SalaryAssignmentPeriod) => void;
  onDeletePeriod: (period: SalaryAssignmentPeriod) => void;
};

function userName(user: CrmUser): string {
  return [user.lastName, user.firstName].filter(Boolean).join(' ') || user.email;
}

/** Подпись получателя периода истории: ФИО либо «не назначен». */
function describeRecipient(period: SalaryAssignmentPeriod): string {
  return period.userId ? (period.userName ?? 'Сотрудник') : 'не назначен';
}

/**
 * Поле назначения получателя фонда (бригадир, ведущий специалист): список показывает
 * действующего на сегодня, выбор открывает «применить с даты»; история — периоды назначения.
 */
export function AssignmentField({
  target,
  label,
  users,
  todayIso,
  busy,
  onPick,
  onEditPeriod,
  onDeletePeriod,
}: Props) {
  const [historyOpen, setHistoryOpen] = useState(false);
  // Действующий на сегодня — из периодов (как ставки и оклады), не из отдельного поля
  const current = findPeriodOn(target.periods, todayIso);

  return (
    <div className={styles.assignmentField}>
      <label className={styles.settingsField}>
        <span>{label}</span>
        <select
          value={current?.userId ?? ''}
          disabled={busy}
          // Выбор не сохранляется сразу: открывается модалка «применить с даты»
          onChange={(e) => onPick(e.target.value)}
        >
          <option value="">— не назначен —</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {userName(u)}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className={styles.addRuleBtn}
        disabled={busy}
        onClick={() => setHistoryOpen((open) => !open)}
      >
        {historyOpen ? 'Скрыть историю' : `История (${target.periods.length})`}
      </button>
      {historyOpen ? (
        <div className={styles.assignmentFieldHistory}>
          <EffectivePeriodsList
            periods={target.periods}
            todayIso={todayIso}
            continuous
            renderValue={describeRecipient}
            onEdit={onEditPeriod}
            onDelete={onDeletePeriod}
            busy={busy}
            emptyText="Не назначался"
          />
        </div>
      ) : null}
    </div>
  );
}
