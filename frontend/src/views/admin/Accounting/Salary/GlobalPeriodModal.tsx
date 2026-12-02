'use client';

import { useEffect, useMemo, useState } from 'react';

import type {
  SalaryGlobalParamsPeriod,
  SalaryGlobalParamsPeriodInput,
} from '@/shared/api/accounting/admin-salary';
import { pickGlobalParamValues } from '@/shared/api/accounting/admin-salary';
import {
  getMoscowTodayIso,
  isValidIsoDate,
  periodsAffectPast,
  validateContinuousChain,
} from '@/shared/lib/effective-periods';
import { Modal } from '@/shared/ui/Modal';

import {
  GlobalParamsFields,
  globalParamsFormFromValues,
  globalParamsValuesFromForm,
} from './GlobalParamsFields';
import { PeriodDatesInputs } from './periods/EffectiveDateModal';
import styles from './periods/EffectivePeriods.module.css';

type Props = {
  isOpen: boolean;
  onClose: () => void;
  /** Редактируемый период. */
  period: SalaryGlobalParamsPeriod | null;
  /** Все периоды общих параметров — для проверки непрерывности шкалы. */
  periods: SalaryGlobalParamsPeriod[];
  busy: boolean;
  /** Ошибка сохранения — исключение (показывается в модалке); успешное завершение закрывает её. */
  onSave: (next: SalaryGlobalParamsPeriodInput[]) => Promise<unknown>;
};

const EMPTY_VALUES: SalaryGlobalParamsPeriod = {
  id: '',
  dateFrom: null,
  dateTo: null,
  taxPercent: 0,
  workModeEnforced: false,
  workModePenaltyRub: 0,
  autoCloseEnforced: false,
  autoClosePenaltyRub: 0,
  cashQrBonusEnforced: false,
  cashQrBonusPercent: 0,
  truancyEnforced: false,
  salesBonusFirstPlace: 0,
  salesBonusSecondPlace: 0,
  salesBonusThirdPlace: 0,
  salesBonusMinSales: 0,
  materialsManagerPercent: 0,
  materialsVsPercent: 0,
  materialsTaxEnforced: false,
};

/** Правка существующего периода общих параметров: границы и значения. */
export function GlobalPeriodModal({ isOpen, onClose, period, periods, busy, onSave }: Props) {
  const [form, setForm] = useState(() => globalParamsFormFromValues(period ?? EMPTY_VALUES));
  const [dateFrom, setDateFrom] = useState(period?.dateFrom ?? '');
  const [dateTo, setDateTo] = useState(period?.dateTo ?? '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !period) return;
    setForm(globalParamsFormFromValues(period));
    setDateFrom(period.dateFrom ?? '');
    setDateTo(period.dateTo ?? '');
    setError(null);
  }, [isOpen, period]);

  const preview = useMemo(() => {
    if (!period) return { error: 'Период не выбран' };
    if (dateFrom && !isValidIsoDate(dateFrom)) return { error: 'Укажите корректную дату начала' };
    if (dateTo && !isValidIsoDate(dateTo)) return { error: 'Укажите корректную дату окончания' };
    if (dateFrom && dateTo && dateTo < dateFrom)
      return { error: 'Дата окончания раньше даты начала' };
    const values = globalParamsValuesFromForm(form);
    if (!values) return { error: 'Все числовые поля должны быть неотрицательными числами' };
    const next: SalaryGlobalParamsPeriod[] = periods.map((item) =>
      item.id === period.id
        ? { id: item.id, dateFrom: dateFrom || null, dateTo: dateTo || null, ...values }
        : item
    );
    const chainError = validateContinuousChain(next);
    if (chainError) return { error: chainError };
    return {
      next,
      affectsPast: periodsAffectPast(periods, next, getMoscowTodayIso(), pickGlobalParamValues, {
        includeToday: false,
      }),
    };
  }, [period, periods, dateFrom, dateTo, form]);

  const handleSave = async () => {
    if (busy || preview.error || !preview.next) return;
    try {
      await onSave(preview.next);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить период');
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Период общих параметров"
      size="md"
      showCloseButton
      compactOnMobile
    >
      <div data-modal-form data-modal-density="compact">
        <p data-modal-form-hint>
          Значения действуют с даты начала по дату окончания включительно. Периоды идут вплотную
          друг к другу, последний — бессрочный.
        </p>

        <PeriodDatesInputs
          range={{ dateFrom, dateTo }}
          onChange={(patch) => {
            if (patch.dateFrom !== undefined) setDateFrom(patch.dateFrom);
            if (patch.dateTo !== undefined) setDateTo(patch.dateTo);
          }}
          disabled={busy}
          idPrefix="global_period"
        />

        <GlobalParamsFields
          form={form}
          onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
          disabled={busy}
          idPrefix="global_period"
        />

        {preview.affectsPast ? (
          <p className={styles.warning}>
            Изменение затрагивает прошедшие периоды: расчёт з/п за них будет пересчитан.
          </p>
        ) : null}
        {preview.error ? <p className={styles.error}>{preview.error}</p> : null}
        {error ? <p data-modal-form-error>{error}</p> : null}

        <div data-modal-form-actions>
          <button type="button" data-modal-btn="secondary" onClick={onClose} disabled={busy}>
            Отмена
          </button>
          <button
            type="button"
            data-admin-mutation
            data-modal-btn="primary"
            disabled={busy || Boolean(preview.error)}
            onClick={() => void handleSave()}
          >
            {busy ? 'Сохранение…' : preview.affectsPast ? 'Сохранить и пересчитать' : 'Сохранить'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
