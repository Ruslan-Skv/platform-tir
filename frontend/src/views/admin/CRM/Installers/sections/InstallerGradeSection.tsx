'use client';

import { useEffect, useMemo, useState } from 'react';

import { type InstallerMaster, saveInstallerGradePeriods } from '@/shared/api/admin-crm';
import {
  formatIsoDateRu,
  getMoscowTodayIso,
  periodsAffectPast,
  removeContinuousPeriod,
} from '@/shared/lib/effective-periods';
import {
  INSTALLER_GRADE_OVERRIDE_OPTIONS,
  type InstallerGradePeriod,
  currentInstallerGrade,
  upcomingInstallerGrade,
} from '@/shared/lib/installer-grades';
import { ConfirmModal } from '@/shared/ui/ConfirmModal';
import { EffectiveDateModal } from '@/views/admin/Accounting/Salary/periods/EffectiveDateModal';
import { EffectivePeriodsList } from '@/views/admin/Accounting/Salary/periods/EffectivePeriodsList';

import styles from '../InstallersPage.module.css';

/** Период разряда в модалке: у нового периода нет id. */
type GradePeriodDraft = Omit<InstallerGradePeriod, 'id'> & { id?: string };

/** Значение периода — сам разряд: по нему проверяем «затрагивает прошедшие дни». */
const gradeValueOf = (period: GradePeriodDraft) => period.grade;

const EMPTY_PERIODS: InstallerGradePeriod[] = [];

type Props = {
  /** Живая карточка мастера (из списка — обновляется после каждого сохранения). */
  installer: InstallerMaster;
  /** Список мастеров перечитывается после каждого сохранения. */
  onChanged: () => Promise<void>;
  onNotice: (message: string) => void;
};

/**
 * Разряд мастера с историей периодов (как оклады и ставки в расчёте з/п): заказ-наряды
 * договоров берут разряд на дату прикрепления мастера к заказ-наряду, поэтому новый разряд
 * действует с даты и не пересчитывает прежние заказ-наряды. Сохраняется сразу.
 */
export function InstallerGradeSection({ installer, onChanged, onNotice }: Props) {
  const todayIso = useMemo(() => getMoscowTodayIso(), []);
  const periods = installer.gradePeriods ?? EMPTY_PERIODS;
  const current = currentInstallerGrade(periods, todayIso);
  const upcoming = upcomingInstallerGrade(periods, todayIso);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  /** replaceId — правка существующего периода; иначе — новый разряд с даты. */
  const [modal, setModal] = useState<{ replaceId?: string } | null>(null);
  const [draftGrade, setDraftGrade] = useState('');
  const [pendingRemoval, setPendingRemoval] = useState<InstallerGradePeriod | null>(null);

  useEffect(() => {
    if (!modal) return;
    const editing = modal.replaceId
      ? periods.find((period) => period.id === modal.replaceId)
      : undefined;
    setDraftGrade(editing?.grade ?? current ?? INSTALLER_GRADE_OVERRIDE_OPTIONS[0].value);
  }, [modal, periods, current]);

  const save = async (next: GradePeriodDraft[]) => {
    setSaving(true);
    try {
      await saveInstallerGradePeriods(installer.id, next);
      onNotice('Разряд сохранён');
      await onChanged();
    } finally {
      setSaving(false);
    }
  };

  /** Удаление периода непрерывной шкалы: соседний разряд занимает его место. */
  const requestRemovePeriod = (period: InstallerGradePeriod) => {
    const next = removeContinuousPeriod(periods, period.id);
    if (periodsAffectPast(periods, next, todayIso, gradeValueOf, { includeToday: false })) {
      setPendingRemoval(period);
      return;
    }
    void save(next);
  };

  // Нестандартный разряд мастера (не 4/5/6) оставляем в списке, чтобы правка его не потеряла.
  const gradeOptions = INSTALLER_GRADE_OVERRIDE_OPTIONS.some(
    (option) => option.value === draftGrade
  )
    ? INSTALLER_GRADE_OVERRIDE_OPTIONS
    : [...INSTALLER_GRADE_OVERRIDE_OPTIONS, { value: draftGrade, label: draftGrade }];

  return (
    <>
      <div data-modal-form-group>
        <span id="installer-grade-label">Разряд</span>
        <div className={styles.gradeSummary}>
          <span className={styles.gradeCurrent}>{current ?? '—'}</span>
          <span className={styles.fieldHint}>сейчас</span>
          {upcoming && upcoming.dateFrom ? (
            <span className={styles.gradeUpcoming}>
              с {formatIsoDateRu(upcoming.dateFrom)} — {upcoming.grade}
            </span>
          ) : null}
        </div>
        <div className={styles.gradeActions}>
          <button
            type="button"
            data-modal-btn="secondary"
            disabled={saving}
            onClick={() => setHistoryOpen((open) => !open)}
          >
            {historyOpen ? 'Свернуть историю' : `История (${periods.length})`}
          </button>
          <button
            type="button"
            data-admin-mutation
            data-modal-btn="primary"
            disabled={saving}
            onClick={() => setModal({})}
          >
            Изменить разряд с даты
          </button>
        </div>
        {historyOpen ? (
          <EffectivePeriodsList<InstallerGradePeriod>
            periods={periods}
            todayIso={todayIso}
            renderValue={(period) => period.grade}
            onEdit={(period) => setModal({ replaceId: period.id })}
            onDelete={(period) => requestRemovePeriod(period)}
            continuous
            busy={saving}
          />
        ) : null}
        <p className={styles.fieldHint}>
          Заказ-наряды договоров берут разряд на дату прикрепления мастера к заказ-наряду: новый
          разряд действует с выбранной даты и не пересчитывает прежние заказ-наряды. Для отдельного
          договора разряд меняется в модалке «Заказ-наряды договора».
        </p>
      </div>

      {modal ? (
        <EffectiveDateModal<GradePeriodDraft>
          isOpen
          onClose={() => setModal(null)}
          subject="разряд"
          periods={periods}
          continuous
          replaceId={modal.replaceId}
          makeDraft={(range) => ({ ...range, grade: draftGrade.trim() })}
          valueOf={gradeValueOf}
          draftError={draftGrade.trim() ? null : 'Укажите разряд'}
          busy={saving}
          description="Новый разряд начнёт действовать с указанной даты. Заказ-наряды договоров, к которым мастер прикреплён раньше, останутся по прежнему разряду."
          affectsPastWarning={({ dateFrom }) =>
            dateFrom
              ? `Дата уже наступила: заказ-наряды договоров, к которым мастер прикреплён с ${formatIsoDateRu(dateFrom)}, будут пересчитаны по новому разряду.`
              : 'Изменение затрагивает прошедшие даты: заказ-наряды договоров за них будут пересчитаны по новому разряду.'
          }
          onApply={async (next) => {
            await save(next);
          }}
        >
          <label className={styles.gradeField}>
            <span>Разряд с этой даты *</span>
            <select
              value={draftGrade}
              disabled={saving}
              onChange={(e) => setDraftGrade(e.target.value)}
            >
              {gradeOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <span className={styles.fieldHint}>
              Надбавка заказ-наряда: 4 разряд — без надбавки, 5 разряд — +5%, 6 разряд — +10%.
            </span>
          </label>
        </EffectiveDateModal>
      ) : null}

      <ConfirmModal
        isOpen={pendingRemoval !== null}
        title="Удалить период разряда?"
        message={`Период уже начался: заказ-наряды договоров, к которым мастер прикреплён с ${pendingRemoval?.dateFrom ? formatIsoDateRu(pendingRemoval.dateFrom) : 'начала учёта'}, будут пересчитаны по соседнему разряду. Продолжить?`}
        confirmText="Удалить"
        variant="danger"
        onClose={() => setPendingRemoval(null)}
        onConfirm={() => {
          const target = pendingRemoval;
          setPendingRemoval(null);
          if (target) void save(removeContinuousPeriod(periods, target.id));
        }}
      />
    </>
  );
}
