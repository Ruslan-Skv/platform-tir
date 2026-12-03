'use client';

import { useEffect, useMemo, useState } from 'react';

import {
  type SalaryDayBasis,
  type SalaryEmployeeSalaryEntry,
  type SalaryEmployeeSalaryPeriod,
  type SalaryEmployeeSalaryPeriodInput,
  type SalaryEmployeeTransportEntry,
  type SalaryEmployeeTransportPeriod,
  type SalaryEmployeeTransportPeriodInput,
  type SalarySalesPlanEntry,
  type SalarySalesPlanPeriod,
  type SalarySalesPlanPeriodInput,
  type SalarySalesPlanValues,
  deleteSalaryEmployeePeriods,
  deleteSalaryEmployeeTransportPeriods,
  deleteSalarySalesPlanPeriods,
  saveSalaryEmployeePeriods,
  saveSalaryEmployeeTransportPeriods,
  saveSalarySalesPlanPeriods,
} from '@/shared/api/accounting/admin-salary';
import type { CrmUser } from '@/shared/api/admin-crm';
import { findPeriodOn, getMoscowTodayIso, periodsAffectPast } from '@/shared/lib/effective-periods';
import { ConfirmModal } from '@/shared/ui/ConfirmModal';

import styles from './SalaryPage.module.css';
import { EffectiveDateModal } from './periods/EffectiveDateModal';
import { EffectivePeriodsList } from './periods/EffectivePeriodsList';
import {
  SALARY_DAY_BASIS_OPTIONS,
  formatDayBasis,
  formatMoneyShort,
  parseDecimal,
} from './salary-page.constants';

type Kind = 'salary' | 'transport' | 'plan';

type Entry = SalaryEmployeeSalaryEntry | SalaryEmployeeTransportEntry | SalarySalesPlanEntry;
type Period = SalaryEmployeeSalaryPeriod | SalaryEmployeeTransportPeriod | SalarySalesPlanPeriod;
type PeriodInput =
  | SalaryEmployeeSalaryPeriodInput
  | SalaryEmployeeTransportPeriodInput
  | SalarySalesPlanPeriodInput;

type Props = {
  kind: Kind;
  entries: Entry[];
  users: CrmUser[];
  busy: boolean;
  /** Периоды загружаются заново после каждого сохранения. */
  onChanged: () => Promise<void>;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
};

const PLAN_FIELDS: Array<{ key: keyof SalarySalesPlanValues; label: string }> = [
  { key: 'threshold1', label: 'Порог 1, ₽ продаж' },
  { key: 'percent1', label: 'Премия 1, %' },
  { key: 'threshold2', label: 'Порог 2, ₽ продаж' },
  { key: 'percent2', label: 'Премия 2, %' },
  { key: 'threshold3', label: 'Порог 3, ₽ продаж' },
  { key: 'percent3', label: 'Премия 3, %' },
];

const COPY = {
  salary: {
    one: 'оклад',
    addEmployee: '+ Оклад сотрудника',
    addPeriod: '+ Добавить период оклада',
    empty: 'Окладов пока нет.',
    saved: 'Оклад сохранён',
    removed: 'Оклад убран',
  },
  transport: {
    one: 'транспортные',
    addEmployee: '+ Транспортные сотрудника',
    addPeriod: '+ Добавить период транспортных',
    empty: 'Доплат «транспортные» пока нет.',
    saved: 'Доплата «транспортные» сохранена',
    removed: 'Доплата «транспортные» убрана',
  },
  plan: {
    one: 'план продаж',
    addEmployee: '+ План менеджера',
    addPeriod: '+ Добавить период плана',
    empty: 'Планов пока нет.',
    saved: 'План сохранён',
    removed: 'План убран',
  },
} as const;

/** Виды с одной месячной суммой (оклад, доплата «транспортные»): поле суммы в периоде, подпись и текст ошибки. */
const AMOUNT = {
  salary: {
    field: 'monthlySalary',
    label: 'Месячный оклад, ₽ *',
    placeholder: '50 000',
    invalid: 'Укажите оклад неотрицательным числом',
  },
  transport: {
    field: 'monthlyAmount',
    label: 'Транспортные, ₽/мес *',
    placeholder: '5 000',
    invalid: 'Укажите сумму доплаты неотрицательным числом',
  },
} as const;

function userName(user: CrmUser): string {
  return [user.lastName, user.firstName].filter(Boolean).join(' ') || user.email;
}

/** Значение периода для списка: оклад (сумма и способ деления), транспортные или пороги плана с премиями. */
function periodValue(period: Period): string {
  if ('monthlySalary' in period) {
    return `${formatMoneyShort(period.monthlySalary)} / мес · ${formatDayBasis(period.dayBasis).toLowerCase()}`;
  }
  if ('monthlyAmount' in period) return `${formatMoneyShort(period.monthlyAmount)} / мес`;
  return (
    PLAN_FIELDS.filter((field) => field.key.startsWith('threshold'))
      .map((field, index) => {
        const threshold = period[field.key as `threshold${1 | 2 | 3}`];
        const percent = period[`percent${index + 1}` as `percent${1 | 2 | 3}`];
        return threshold > 0 ? `от ${formatMoneyShort(threshold)} — ${percent}%` : null;
      })
      .filter(Boolean)
      .join(' · ') || 'пороги не заданы'
  );
}

/** Ключ значения периода — для сравнения «затрагивает прошедшие дни». */
function periodValueKey(period: PeriodInput): string {
  // Способ деления — часть значения периода оклада: его смена тоже пересчитывает прошедшие дни
  if ('monthlySalary' in period) return `salary:${period.monthlySalary}|${period.dayBasis}`;
  if ('monthlyAmount' in period) return `transport:${period.monthlyAmount}`;
  return PLAN_FIELDS.map((field) => `${field.key}:${period[field.key]}`).join('|');
}

/**
 * Оклады, доплаты «транспортные» и планы продаж по сотрудникам: текущее значение, история
 * периодов, добавление «с даты» и правка периода. Сохраняется сразу.
 */
export function EmployeePeriodsSection({
  kind,
  entries,
  users,
  busy,
  onChanged,
  onError,
  onNotice,
}: Props) {
  const copy = COPY[kind];
  const todayIso = useMemo(() => getMoscowTodayIso(), []);
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** entry null — новый сотрудник; replaceId — правка существующего периода. */
  const [modal, setModal] = useState<{ entry: Entry | null; replaceId?: string } | null>(null);
  const [draftUserId, setDraftUserId] = useState('');
  const [draft, setDraft] = useState<Record<string, string>>({});
  /** Способ деления оклада на дневные доли в модалке (только для оклада). */
  const [draftBasis, setDraftBasis] = useState<SalaryDayBasis>('CALENDAR_DAYS');
  const [pendingRemoval, setPendingRemoval] = useState<{ entry: Entry; next: Period[] } | null>(
    null
  );

  /** Поля месячной суммы (оклад, доплата); null — у плана продаж пороги и премии. */
  const amount = kind === 'plan' ? null : AMOUNT[kind];

  useEffect(() => {
    if (!modal) return;
    setDraftUserId(modal.entry?.userId ?? '');
    const editing = modal.replaceId
      ? modal.entry?.periods.find((period) => period.id === modal.replaceId)
      : undefined;
    const valueOf = (key: string) =>
      String((editing as Record<string, unknown> | undefined)?.[key] ?? '');
    setDraft(
      amount
        ? { [amount.field]: valueOf(amount.field) }
        : Object.fromEntries(PLAN_FIELDS.map((field) => [field.key, valueOf(field.key)]))
    );
    // Новый период оклада по умолчанию делится так же, как действующий на сегодня (или последний)
    const entryPeriods = (modal.entry?.periods ?? []) as Period[];
    const reference =
      (editing as Period | undefined) ??
      findPeriodOn(entryPeriods, todayIso) ??
      entryPeriods[entryPeriods.length - 1];
    setDraftBasis(reference && 'monthlySalary' in reference ? reference.dayBasis : 'CALENDAR_DAYS');
  }, [modal, kind, amount, todayIso]);

  const run = async (action: () => Promise<unknown>, successMessage: string) => {
    setSaving(true);
    try {
      await action();
      onNotice(successMessage);
      await onChanged();
      return true;
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Не удалось сохранить');
      return false;
    } finally {
      setSaving(false);
    }
  };

  /** Значения из полей; текст ошибки, если какое-то поле не число. */
  const draftValues = (): { values: Record<string, number>; error: string | null } => {
    if (amount) {
      const value = parseDecimal(draft[amount.field] ?? '');
      return value === null || value < 0
        ? { values: {}, error: amount.invalid }
        : { values: { [amount.field]: value }, error: null };
    }
    const values: Record<string, number> = {};
    for (const field of PLAN_FIELDS) {
      const value = parseDecimal(draft[field.key] ?? '');
      if (value === null || value < 0) {
        return { values: {}, error: 'Все поля должны быть неотрицательными числами' };
      }
      if (field.key.startsWith('percent') && value > 100) {
        return { values: {}, error: 'Премия не может превышать 100%' };
      }
      values[field.key] = value;
    }
    return { values, error: null };
  };

  const modalEntry = modal?.entry ?? null;
  const modalUserId = modalEntry?.userId ?? draftUserId;
  const modalPeriods = (modalEntry?.periods ?? []) as Period[];
  const { values: draftNumbers, error: draftError } = useMemo(draftValues, [draft, amount]);

  /** Сохранить полный список периодов сотрудника — маршрут зависит от вида настройки. */
  const savePeriods = (userId: string, next: PeriodInput[]) => {
    if (kind === 'salary') {
      return saveSalaryEmployeePeriods(userId, next as SalaryEmployeeSalaryPeriodInput[]);
    }
    if (kind === 'transport') {
      return saveSalaryEmployeeTransportPeriods(
        userId,
        next as SalaryEmployeeTransportPeriodInput[]
      );
    }
    return saveSalarySalesPlanPeriods(userId, next as SalarySalesPlanPeriodInput[]);
  };

  /** Удалить все периоды сотрудника (оклад, доплата или план больше не действуют). */
  const removeAllPeriods = (userId: string) => {
    if (kind === 'salary') return deleteSalaryEmployeePeriods(userId);
    if (kind === 'transport') return deleteSalaryEmployeeTransportPeriods(userId);
    return deleteSalarySalesPlanPeriods(userId);
  };

  const removePeriods = async (entry: Entry, next: Period[]) => {
    if (next.length === 0) {
      const ok = await run(() => removeAllPeriods(entry.userId), copy.removed);
      if (ok) setExpandedUserId((current) => (current === entry.userId ? null : current));
      return;
    }
    await run(() => savePeriods(entry.userId, next as PeriodInput[]), copy.removed);
  };

  const requestRemovePeriod = (entry: Entry, period: Period) => {
    const all = entry.periods as Period[];
    const next = all.filter((item) => item.id !== period.id);
    if (periodsAffectPast(all, next, todayIso, periodValueKey, { includeToday: false })) {
      setPendingRemoval({ entry, next });
      return;
    }
    void removePeriods(entry, next);
  };

  return (
    <>
      {entries.length === 0 ? <p className={styles.mutedCell}>{copy.empty}</p> : null}
      <div className={styles.periodRows}>
        {entries.map((entry) => {
          const periods = entry.periods as Period[];
          const current = findPeriodOn(periods, todayIso);
          const expanded = expandedUserId === entry.userId;
          return (
            <div key={entry.userId} className={styles.periodRow}>
              <div className={styles.periodRowHead}>
                <span className={styles.nameCell}>{entry.userName || 'Сотрудник'}</span>
                <span className={styles.mutedCell}>
                  {current ? `сейчас: ${periodValue(current)}` : 'сейчас значение не действует'}
                </span>
                <button
                  type="button"
                  className={styles.addRuleBtn}
                  disabled={saving || busy}
                  onClick={() => setExpandedUserId(expanded ? null : entry.userId)}
                >
                  {expanded ? 'Свернуть историю' : `История (${periods.length})`}
                </button>
                <button
                  type="button"
                  className={styles.addRuleBtn}
                  disabled={saving || busy}
                  onClick={() => setModal({ entry })}
                >
                  {copy.addPeriod}
                </button>
              </div>
              {expanded ? (
                <EffectivePeriodsList
                  periods={periods}
                  todayIso={todayIso}
                  renderValue={periodValue}
                  onEdit={(period) => setModal({ entry, replaceId: period.id })}
                  onDelete={(period) => requestRemovePeriod(entry, period)}
                  busy={saving || busy}
                />
              ) : null}
            </div>
          );
        })}
      </div>
      <div className={styles.settingsAddRow}>
        <button
          data-admin-mutation
          type="button"
          className={styles.addRuleBtn}
          disabled={saving || busy}
          onClick={() => setModal({ entry: null })}
        >
          {copy.addEmployee}
        </button>
      </div>

      {modal ? (
        <EffectiveDateModal<PeriodInput>
          isOpen
          onClose={() => setModal(null)}
          subject={copy.one}
          periods={modalPeriods}
          replaceId={modal.replaceId}
          makeDraft={(range) =>
            ({
              ...range,
              ...draftNumbers,
              // Способ деления — часть значения периода оклада (у доплаты и плана его нет)
              ...(kind === 'salary' ? { dayBasis: draftBasis } : {}),
            }) as PeriodInput
          }
          valueOf={periodValueKey}
          draftError={!modalEntry && !modalUserId ? 'Выберите сотрудника' : draftError}
          busy={saving}
          onApply={async (next) => {
            if (!modalUserId) throw new Error('Выберите сотрудника');
            await run(() => savePeriods(modalUserId, next), copy.saved);
          }}
        >
          {modalEntry ? null : (
            <label className={styles.settingsField}>
              <span>Сотрудник *</span>
              <select
                value={draftUserId}
                disabled={saving}
                onChange={(e) => setDraftUserId(e.target.value)}
              >
                <option value="">— выберите сотрудника —</option>
                {users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {userName(user)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {amount ? (
            <label className={styles.settingsField}>
              <span>{amount.label}</span>
              <input
                type="text"
                inputMode="decimal"
                placeholder={amount.placeholder}
                value={draft[amount.field] ?? ''}
                disabled={saving}
                onChange={(e) =>
                  setDraft((current) => ({ ...current, [amount.field]: e.target.value }))
                }
              />
            </label>
          ) : (
            <div className={styles.settingsGridNumbers}>
              {PLAN_FIELDS.map((field) => (
                <label key={field.key} className={styles.settingsField}>
                  <span>{field.label}</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={draft[field.key] ?? ''}
                    disabled={saving}
                    onChange={(e) =>
                      setDraft((current) => ({ ...current, [field.key]: e.target.value }))
                    }
                  />
                </label>
              ))}
            </div>
          )}
          {kind === 'salary' ? (
            <label className={styles.settingsField}>
              <span>Дневная доля оклада *</span>
              <select
                value={draftBasis}
                disabled={saving}
                onChange={(e) => setDraftBasis(e.target.value as SalaryDayBasis)}
              >
                {SALARY_DAY_BASIS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <span className={styles.mutedCell}>
                По календарным дням — оклад / число дней в месяце за каждый день. По рабочим дням
                графика — оклад / число рабочих дней в месяце за каждый рабочий день по графику
                сотрудника (настройки рабочих дней); выходные и праздники не начисляются, прогул
                стоит дневную долю. Действует с даты периода.
              </span>
            </label>
          ) : null}
        </EffectiveDateModal>
      ) : null}

      <ConfirmModal
        isOpen={pendingRemoval !== null}
        title={`Удалить период: ${copy.one}?`}
        message="Период уже начался: расчёт з/п за прошедшие дни без него будет пересчитан. Продолжить?"
        confirmText="Удалить"
        variant="danger"
        onClose={() => setPendingRemoval(null)}
        onConfirm={() => {
          const target = pendingRemoval;
          setPendingRemoval(null);
          if (target) void removePeriods(target.entry, target.next);
        }}
      />
    </>
  );
}
