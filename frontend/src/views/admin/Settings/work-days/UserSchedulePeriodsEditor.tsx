'use client';

import { type FormEvent, useEffect, useMemo, useState } from 'react';

import {
  type WeeklySchedule,
  type WorkDaySchedulePeriod,
  type WorkDaySchedulePeriodInput,
} from '@/shared/api/crm/admin-work-days';
import { ConfirmModal } from '@/shared/ui/ConfirmModal';

import styles from './UserSchedulePeriodsEditor.module.css';
import { WeeklyScheduleEditor } from './WeeklyScheduleEditor';
import {
  type SchedulePeriodDraft,
  addDaysIso,
  describePeriodRange,
  findOverlappingPeriod,
  findSchedulePeriodOn,
  formatIsoDateRu,
  getMoscowTodayIso,
  getSchedulePeriodStatus,
  insertSchedulePeriod,
  isValidIsoDate,
  periodsAffectPast,
  sortSchedulePeriods,
  toSchedulePeriodInput,
} from './user-schedule-periods.utils';
import {
  buildWeeklyScheduleFromLegacy,
  describeWeeklySchedule,
  normalizeWeeklySchedule,
} from './weekly-schedule.utils';

const DEFAULT_WEEKLY_LEGACY = {
  workDayStartTime: '09:00',
  workDayEndTime: '18:00',
  workDaysOfWeek: [1, 2, 3, 4, 5],
  gracePeriodMinutes: 10,
};

type PeriodDraft = SchedulePeriodDraft & { id?: string };

type FormState = {
  mode: 'add' | 'edit';
  id?: string;
  /** '' — с начала учёта */
  dateFrom: string;
  /** '' — бессрочно */
  dateTo: string;
  weekly: WeeklySchedule;
  returnPrevious: boolean;
};

type FormPreview = {
  draft: PeriodDraft;
  /** Итоговый список периодов (null, пока форма не прошла проверку). */
  next: PeriodDraft[] | null;
  error: string | null;
  /** Предыдущий период, который будет обрезан накануне даты начала. */
  cutPeriod: PeriodDraft | null;
  cutEnd: string | null;
};

const STATUS_LABELS = { current: 'действует', past: 'истёк', future: 'будущий' } as const;

const STATUS_BADGE_CLASS = {
  current: styles.badgeCurrent,
  past: styles.badgePast,
  future: styles.badgeFuture,
} as const;

function conflictMessage(period: SchedulePeriodDraft): string {
  return `Период пересекается с периодом ${describePeriodRange(period)}. Удалите или сократите его.`;
}

/** Приведение графика к полному виду (все 7 дней) для редактора и описания. */
function toFullWeekly(schedule: WeeklySchedule | null | undefined): WeeklySchedule {
  return (
    normalizeWeeklySchedule(schedule, DEFAULT_WEEKLY_LEGACY) ??
    buildWeeklyScheduleFromLegacy(DEFAULT_WEEKLY_LEGACY)
  );
}

type Props = {
  periods: WorkDaySchedulePeriod[];
  /** Действующий сегодня график сотрудника (свой период на сегодня либо график офиса). */
  currentWeekly: WeeklySchedule | null;
  /** Название офиса для подсказки «вне периодов — график офиса». */
  officeName: string | null;
  busy: boolean;
  /** Сохранить полный список периодов; при ошибке бросает исключение — форма остаётся открытой. */
  onSave: (periods: WorkDaySchedulePeriodInput[]) => Promise<void>;
  onFormOpenChange: (open: boolean) => void;
};

/** Периоды индивидуального графика сотрудника: список, добавление «с даты», правка, удаление. */
export function UserSchedulePeriodsEditor({
  periods,
  currentWeekly,
  officeName,
  busy,
  onSave,
  onFormOpenChange,
}: Props) {
  const todayIso = useMemo(() => getMoscowTodayIso(), []);
  const [form, setForm] = useState<FormState | null>(null);
  // Список, ожидающий подтверждения пересчёта прошедших дней
  const [pendingConfirm, setPendingConfirm] = useState<PeriodDraft[] | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const formOpen = form !== null;
  useEffect(() => {
    onFormOpenChange(formOpen);
  }, [formOpen, onFormOpenChange]);

  const current = findSchedulePeriodOn(periods, todayIso);

  const openAddForm = () => {
    setSaveError(null);
    setForm({
      mode: 'add',
      dateFrom: todayIso,
      dateTo: '',
      weekly: toFullWeekly(currentWeekly),
      returnPrevious: false,
    });
  };

  const openEditForm = (period: WorkDaySchedulePeriod) => {
    setSaveError(null);
    setForm({
      mode: 'edit',
      id: period.id,
      dateFrom: period.dateFrom ?? '',
      dateTo: period.dateTo ?? '',
      weekly: toFullWeekly(period.weeklySchedule),
      returnPrevious: false,
    });
  };

  const persist = async (next: PeriodDraft[]) => {
    try {
      await onSave(next.map(toSchedulePeriodInput));
      setForm(null);
    } catch (e) {
      // Ошибка сервера (например, пересечение периодов) — показываем в форме, форму оставляем открытой
      setSaveError(e instanceof Error ? e.message : 'Не удалось сохранить график сотрудника');
    }
  };

  const requestSave = (next: PeriodDraft[]) => {
    if (periodsAffectPast(periods, next, todayIso)) {
      setPendingConfirm(next);
      return;
    }
    void persist(next);
  };

  const removePeriod = (period: WorkDaySchedulePeriod) => {
    requestSave(periods.filter((item) => item.id !== period.id));
  };

  // Проверка формы — на каждом изменении, чтобы подсказки были живыми
  const preview = useMemo<FormPreview | null>(() => {
    if (!form) return null;
    const draft: PeriodDraft = {
      id: form.mode === 'edit' ? form.id : undefined,
      dateFrom: form.dateFrom || null,
      dateTo: form.dateTo || null,
      weeklySchedule: form.weekly,
    };
    if (form.dateFrom && !isValidIsoDate(form.dateFrom)) {
      return {
        draft,
        next: null,
        error: 'Укажите дату начала периода',
        cutPeriod: null,
        cutEnd: null,
      };
    }
    if (form.dateTo && !isValidIsoDate(form.dateTo)) {
      return {
        draft,
        next: null,
        error: 'Укажите дату окончания периода',
        cutPeriod: null,
        cutEnd: null,
      };
    }
    if (form.dateFrom && form.dateTo && form.dateTo < form.dateFrom) {
      return {
        draft,
        next: null,
        error: 'Дата окончания раньше даты начала',
        cutPeriod: null,
        cutEnd: null,
      };
    }
    const cutEnd = draft.dateFrom ? addDaysIso(draft.dateFrom, -1) : null;
    if (form.mode === 'edit') {
      const conflict = findOverlappingPeriod(periods, draft, form.id);
      if (conflict) {
        return {
          draft,
          next: null,
          error: conflictMessage(conflict),
          cutPeriod: null,
          cutEnd: null,
        };
      }
      return {
        draft,
        next: sortSchedulePeriods(
          periods.map((item) => (item.id === form.id ? { ...item, ...draft } : item))
        ),
        error: null,
        cutPeriod: null,
        cutEnd: null,
      };
    }
    const inserted = insertSchedulePeriod(periods, draft, { returnPrevious: form.returnPrevious });
    return {
      draft,
      next: inserted.conflict ? null : inserted.periods,
      error: inserted.conflict ? conflictMessage(inserted.conflict) : null,
      cutPeriod: inserted.cutPeriod,
      cutEnd,
    };
  }, [form, periods]);

  const affectsPast = Boolean(preview?.next && periodsAffectPast(periods, preview.next, todayIso));
  const canReturnPrevious =
    form?.mode === 'add' && Boolean(preview?.cutPeriod) && Boolean(form.dateTo);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || !preview?.next) return;
    requestSave(preview.next);
  };

  return (
    <div className={styles.wrap}>
      <div className={styles.head}>
        <h4 className={styles.title}>Индивидуальные графики</h4>
        <button
          type="button"
          className={styles.addButton}
          disabled={busy || formOpen}
          onClick={openAddForm}
        >
          + Добавить период
        </button>
      </div>

      {periods.length === 0 ? (
        <p className={styles.hint}>
          Своих периодов нет{officeName ? ` — работает по графику офиса «${officeName}»` : ''}.
        </p>
      ) : (
        <ul className={styles.list}>
          {periods.map((period) => {
            const status = getSchedulePeriodStatus(period, todayIso);
            return (
              <li
                key={period.id}
                className={`${styles.item}${status === 'current' ? ` ${styles.itemCurrent}` : ''}${
                  status === 'past' ? ` ${styles.itemPast}` : ''
                }`}
              >
                <div className={styles.itemMain}>
                  <span className={styles.itemDates}>
                    {describePeriodRange(period)}
                    <span className={`${styles.badge} ${STATUS_BADGE_CLASS[status]}`}>
                      {STATUS_LABELS[status]}
                    </span>
                  </span>
                  <span className={styles.itemSchedule}>
                    {describeWeeklySchedule(toFullWeekly(period.weeklySchedule))}
                  </span>
                </div>
                <span className={styles.itemActions}>
                  <button
                    type="button"
                    className={styles.actionButton}
                    disabled={busy || formOpen}
                    onClick={() => openEditForm(period)}
                  >
                    Изменить
                  </button>
                  <button
                    type="button"
                    className={`${styles.actionButton} ${styles.actionButtonDanger}`}
                    data-admin-mutation
                    disabled={busy || formOpen}
                    onClick={() => removePeriod(period)}
                    title="Удалить период графика"
                  >
                    Удалить
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {officeName && !current ? (
        <p className={styles.hint}>
          Сейчас — график офиса «{officeName}»
          {currentWeekly ? `: ${describeWeeklySchedule(toFullWeekly(currentWeekly))}` : ''}.
        </p>
      ) : null}

      {form ? (
        <form className={styles.form} onSubmit={submit}>
          <h4 className={styles.formTitle}>
            {form.mode === 'add' ? 'Новый период графика' : 'Изменение периода графика'}
          </h4>
          <div className={styles.formRow}>
            <label className={styles.field}>
              Начало
              <input
                type="date"
                className={styles.input}
                value={form.dateFrom}
                disabled={busy}
                onChange={(e) => setForm({ ...form, dateFrom: e.target.value })}
              />
              <span className={styles.fieldHint}>Пусто — с начала учёта</span>
            </label>
            <label className={styles.field}>
              Окончание
              <input
                type="date"
                className={styles.input}
                value={form.dateTo}
                disabled={busy}
                min={form.dateFrom || undefined}
                onChange={(e) => setForm({ ...form, dateTo: e.target.value })}
              />
              <span className={styles.fieldHint}>Пусто — бессрочно («начиная с даты»)</span>
            </label>
          </div>

          <WeeklyScheduleEditor
            schedule={form.weekly}
            disabled={busy}
            onChange={(weekly) => setForm({ ...form, weekly })}
          />

          {canReturnPrevious && preview?.cutPeriod && preview.cutEnd ? (
            <>
              <p className={styles.hint}>
                График {describePeriodRange(preview.cutPeriod)} будет действовать по{' '}
                {formatIsoDateRu(preview.cutEnd)}.
              </p>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={form.returnPrevious}
                  disabled={busy}
                  onChange={(e) => setForm({ ...form, returnPrevious: e.target.checked })}
                />
                <span>Вернуть прежний график после окончания этого периода</span>
              </label>
            </>
          ) : null}

          {affectsPast && preview?.next ? (
            <p className={styles.warning}>
              {form.dateFrom
                ? `Период уже начался: учёт рабочих дней с ${formatIsoDateRu(form.dateFrom)} по сегодня будет пересчитан по этому графику.`
                : 'Период «с начала учёта»: учёт рабочих дней за прошедшие дни будет пересчитан по этому графику.'}
            </p>
          ) : null}

          {(preview?.error ?? saveError) ? (
            <p className={styles.error}>{preview?.error ?? saveError}</p>
          ) : null}

          <div className={styles.actions}>
            <button
              type="submit"
              className={styles.primaryButton}
              data-admin-mutation
              disabled={busy || !preview?.next}
            >
              {busy ? 'Сохранение…' : 'Сохранить'}
            </button>
            <button
              type="button"
              className={styles.actionButton}
              disabled={busy}
              onClick={() => setForm(null)}
            >
              Отмена
            </button>
          </div>
        </form>
      ) : null}

      <ConfirmModal
        isOpen={pendingConfirm !== null}
        title="Пересчитать прошедшие дни?"
        message="Изменение затрагивает прошедшие дни: учёт рабочих дней за эти даты будет пересчитан по новому графику (в журнале и в удержаниях за прогулы). Продолжить?"
        confirmText="Сохранить"
        onClose={() => setPendingConfirm(null)}
        onConfirm={() => {
          const next = pendingConfirm;
          setPendingConfirm(null);
          if (next) void persist(next);
        }}
      />
    </div>
  );
}
