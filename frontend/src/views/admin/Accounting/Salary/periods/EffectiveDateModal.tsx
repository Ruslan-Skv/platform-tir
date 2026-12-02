'use client';

import { type ReactNode, useMemo, useState } from 'react';

import {
  type EffectivePeriod,
  addDaysIso,
  describePeriodRange,
  findOverlappingPeriod,
  formatIsoDateRu,
  getMoscowTodayIso,
  insertPeriod,
  isValidIsoDate,
  periodsAffectPast,
  sortPeriods,
} from '@/shared/lib/effective-periods';
import { Modal } from '@/shared/ui/Modal';

import styles from './EffectivePeriods.module.css';

export type EffectiveDateRange = {
  /** '' — с начала учёта. */
  dateFrom: string;
  /** '' — бессрочно. */
  dateTo: string;
  returnPrevious: boolean;
};

/** Поля границ периода: дата начала и (для необязательных шкал) дата окончания. */
export function PeriodDatesInputs({
  range,
  onChange,
  disabled = false,
  allowOpenStart = true,
  withEnd = true,
  idPrefix = 'period',
}: {
  range: Pick<EffectiveDateRange, 'dateFrom' | 'dateTo'>;
  onChange: (patch: Partial<Pick<EffectiveDateRange, 'dateFrom' | 'dateTo'>>) => void;
  disabled?: boolean;
  /** Разрешить пустую дату начала («с начала учёта»). */
  allowOpenStart?: boolean;
  /** Показывать дату окончания (иначе период всегда бессрочный). */
  withEnd?: boolean;
  idPrefix?: string;
}) {
  return (
    <div className={styles.datesRow}>
      <label className={styles.dateField}>
        Начало действия
        <input
          id={`${idPrefix}_date_from`}
          type="date"
          value={range.dateFrom}
          disabled={disabled || !allowOpenStart}
          onChange={(e) => onChange({ dateFrom: e.target.value })}
        />
        <span className={styles.dateHint}>
          {allowOpenStart ? 'Пусто — с начала учёта' : 'Дата, с которой применяются значения'}
        </span>
      </label>
      {withEnd ? (
        <label className={styles.dateField}>
          Окончание
          <input
            id={`${idPrefix}_date_to`}
            type="date"
            value={range.dateTo}
            disabled={disabled}
            min={range.dateFrom || undefined}
            onChange={(e) => onChange({ dateTo: e.target.value })}
          />
          <span className={styles.dateHint}>Пусто — бессрочно</span>
        </label>
      ) : null}
    </div>
  );
}

type Props<T extends { dateFrom: string | null; dateTo: string | null; id?: string }> = {
  isOpen: boolean;
  onClose: () => void;
  /** Чего касаются значения: «параметры расчёта», «ставки направления», «оклад». */
  subject: string;
  /** Действующие периоды: по ним считается обрезка прежнего и пересечения. */
  periods: T[];
  /**
   * Новый период с заданными границами (значения задаются внутри). Вызывается только у открытой
   * модалки и когда границы заполнены верно (иначе показывается draftError).
   */
  makeDraft: (range: { dateFrom: string | null; dateTo: string | null }) => T;
  /** Какие поля составляют значение — для проверки «затрагивает прошедшие дни». */
  valueOf: (period: T) => unknown;
  /** Непрерывная шкала: только «с даты», без даты окончания. */
  continuous?: boolean;
  /** Правка существующего периода: новый период заменяет период с этим id. */
  replaceId?: string;
  /** Ошибка заполнения значений (считает вызывающий): применение недоступно. */
  draftError?: string | null;
  busy: boolean;
  /** Дополнительное содержимое над полями дат (например, сводка значений). */
  children?: ReactNode;
  /** Пояснение над полями дат (по умолчанию — про расчёт з/п за прошедшие периоды). */
  description?: ReactNode;
  /** Предупреждение, когда изменение затрагивает прошедшие дни (по умолчанию — про расчёт з/п). */
  affectsPastWarning?: (args: { dateFrom: string | null }) => ReactNode;
  onApply: (next: T[]) => Promise<void>;
};

/**
 * «Применить значения с даты»: прежний период обрезается накануне, для необязательной
 * шкалы можно задать окончание и вернуть прежние значения после. Предупреждает,
 * когда изменение затрагивает прошедшие дни.
 */
export function EffectiveDateModal<
  T extends { dateFrom: string | null; dateTo: string | null; id?: string },
>({
  isOpen,
  onClose,
  subject,
  periods,
  makeDraft,
  valueOf,
  continuous = false,
  replaceId,
  draftError,
  busy,
  children,
  description,
  affectsPastWarning,
  onApply,
}: Props<T>) {
  return (
    <EffectiveDateModalInner
      key={replaceId ? `edit-${replaceId}` : isOpen ? 'open' : 'closed'}
      {...{
        isOpen,
        onClose,
        subject,
        periods,
        makeDraft,
        valueOf,
        continuous,
        replaceId,
        draftError,
        busy,
        children,
        description,
        affectsPastWarning,
        onApply,
      }}
    />
  );
}

function EffectiveDateModalInner<
  T extends { dateFrom: string | null; dateTo: string | null; id?: string },
>({
  isOpen,
  onClose,
  subject,
  periods,
  makeDraft,
  valueOf,
  continuous,
  replaceId,
  draftError,
  busy,
  children,
  description,
  affectsPastWarning,
  onApply,
}: Props<T>) {
  const replacing = replaceId ? periods.find((period) => period.id === replaceId) : undefined;
  const [range, setRange] = useState<EffectiveDateRange>(() => ({
    dateFrom: replacing?.dateFrom ?? getMoscowTodayIso(),
    dateTo: replacing?.dateTo ?? '',
    returnPrevious: false,
  }));
  const [error, setError] = useState<string | null>(null);
  const todayIso = getMoscowTodayIso();
  const allowOpenStart = periods.length === 0 || Boolean(replacing);

  // Закрытой модалке предпросчёт не нужен: панель остаётся смонтированной, пока играет анимация
  // закрытия, а значения к этому моменту могут быть сброшены — makeDraft кидет ошибку
  const preview = useMemo(() => {
    if (!isOpen) return null;
    if (draftError) return { error: draftError };
    if (range.dateFrom && !isValidIsoDate(range.dateFrom))
      return { error: 'Укажите корректную дату начала' };
    if (!allowOpenStart && !range.dateFrom) return { error: 'Укажите дату начала' };
    if (range.dateTo && !isValidIsoDate(range.dateTo))
      return { error: 'Укажите корректную дату окончания' };
    if (range.dateFrom && range.dateTo && range.dateTo < range.dateFrom) {
      return { error: 'Дата окончания раньше даты начала' };
    }
    const draft = makeDraft({
      dateFrom: range.dateFrom || null,
      dateTo: continuous || !range.dateTo ? null : range.dateTo,
    });
    const inserted = replaceId
      ? replacePeriod(periods, draft, replaceId)
      : insertPeriod(periods, draft, { returnPrevious: range.returnPrevious });
    if (inserted.conflict) {
      return {
        error: `Период пересекается с периодом ${describePeriodRange(inserted.conflict)}. Измените даты или удалите тот период.`,
      };
    }
    const cutEnd = inserted.cutPeriod && range.dateFrom ? addDaysIso(range.dateFrom, -1) : null;
    return {
      next: inserted.periods,
      cutPeriod: inserted.cutPeriod,
      cutEnd,
      affectsPast: periodsAffectPast(periods, inserted.periods, todayIso, valueOf, {
        includeToday: false,
      }),
    };
  }, [
    isOpen,
    range,
    periods,
    makeDraft,
    valueOf,
    continuous,
    allowOpenStart,
    todayIso,
    replaceId,
    draftError,
  ]);

  const canReturnPrevious =
    !continuous &&
    !replaceId &&
    Boolean(range.dateTo) &&
    Boolean(preview?.cutPeriod) &&
    !preview?.error;

  const handleApply = async () => {
    if (!preview || busy || preview.error || !preview.next) return;
    try {
      await onApply(preview.next);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить');
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Применить ${subject} с даты`}
      size="sm"
      showCloseButton
      compactOnMobile
    >
      <div data-modal-form data-modal-density="compact">
        <p data-modal-form-hint>
          {description ??
            'Значения начнут действовать с указанной даты. Расчёт за прошедшие периоды остаётся по прежним значениям.'}
        </p>

        {children}

        <PeriodDatesInputs
          range={range}
          onChange={(patch) => setRange((current) => ({ ...current, ...patch }))}
          disabled={busy}
          allowOpenStart={allowOpenStart}
          withEnd={!continuous}
          idPrefix="effective_date"
        />

        {preview?.cutPeriod && preview?.cutEnd ? (
          <p className={styles.hint}>
            Значения периода {describePeriodRange(preview.cutPeriod)} будут действовать по{' '}
            {formatIsoDateRu(preview.cutEnd)}.
          </p>
        ) : null}

        {replacing && (replacing.dateFrom || replacing.dateTo) && !preview?.error ? (
          <p className={styles.hint}>Ранее период действовал {describePeriodRange(replacing)}.</p>
        ) : null}

        {canReturnPrevious ? (
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={range.returnPrevious}
              disabled={busy}
              onChange={(e) =>
                setRange((current) => ({ ...current, returnPrevious: e.target.checked }))
              }
            />
            <span>Вернуть прежние значения после окончания этого периода</span>
          </label>
        ) : null}

        {preview?.affectsPast ? (
          <p className={styles.warning}>
            {affectsPastWarning
              ? affectsPastWarning({ dateFrom: range.dateFrom || null })
              : range.dateFrom
                ? `Дата уже наступила: расчёт з/п за прошедшие дни с ${formatIsoDateRu(range.dateFrom)} будет пересчитан по новым значениям.`
                : 'Изменение затрагивает прошедшие периоды: расчёт з/п за них будет пересчитан по новым значениям.'}
          </p>
        ) : null}

        {preview?.error ? <p className={styles.error}>{preview.error}</p> : null}
        {error ? <p data-modal-form-error>{error}</p> : null}

        <div data-modal-form-actions>
          <button type="button" data-modal-btn="secondary" onClick={onClose} disabled={busy}>
            Отмена
          </button>
          <button
            type="button"
            data-admin-mutation
            data-modal-btn="primary"
            disabled={busy || Boolean(preview?.error)}
            onClick={() => void handleApply()}
          >
            {busy
              ? 'Применение…'
              : replacing
                ? preview?.affectsPast
                  ? 'Сохранить и пересчитать'
                  : 'Сохранить'
                : preview?.affectsPast
                  ? 'Применить и пересчитать'
                  : 'Применить'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** Правка периода: новый период заменяет период с id; остальные не должны пересекаться с ним. */
function replacePeriod<T extends EffectivePeriod & { id?: string }>(
  periods: T[],
  draft: T,
  replaceId: string
) {
  const conflict = findOverlappingPeriod(periods, draft, replaceId);
  if (conflict) return { periods, cutPeriod: null, conflict };
  return {
    periods: sortPeriods(periods.map((period) => (period.id === replaceId ? draft : period))),
    cutPeriod: null,
    conflict: null,
  };
}
