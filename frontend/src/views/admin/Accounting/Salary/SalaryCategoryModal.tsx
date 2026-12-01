'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import type {
  SalaryCategory,
  SalaryCategoryRatesPeriod,
  SalaryCategoryRatesPeriodInput,
  SalaryCategoryRatesValues,
} from '@/shared/api/accounting/admin-salary';
import { pickCategoryRateValues } from '@/shared/api/accounting/admin-salary';
import {
  getMoscowTodayIso,
  isValidIsoDate,
  periodsAffectPast,
  validateContinuousChain,
} from '@/shared/lib/effective-periods';
import { Modal } from '@/shared/ui/Modal';

import styles from './SalaryPage.module.css';
import type { SalaryCategoryInput } from './hooks/useSalarySettings';
import { PeriodDatesInputs } from './periods/EffectiveDateModal';
import periodStyles from './periods/EffectivePeriods.module.css';
import { EffectivePeriodsList } from './periods/EffectivePeriodsList';
import { formatPercent, parseDecimal } from './salary-page.constants';

type SalaryCategoryModalProps = {
  isOpen: boolean;
  onClose: () => void;
  /** Редактируемое направление; null — создание нового. */
  category: SalaryCategory | null;
  saving: boolean;
  /** Сохранение периода ставок (второй экран модалки). */
  ratesSaving: boolean;
  todayIso: string;
  onSubmit: (input: SalaryCategoryInput) => void;
  onSaveRatesPeriod: (next: SalaryCategoryRatesPeriodInput[]) => Promise<boolean>;
  /** Удаление периода из истории (родитель при необходимости просит подтверждение). */
  onDeleteRatePeriod: (period: SalaryCategoryRatesPeriod) => void;
};

const RATE_FIELDS = [
  { key: 'vsPercent', label: '% ВС' },
  { key: 'splitSign', label: 'Сплит при заключении' },
  { key: 'splitClose', label: 'Сплит при закрытии' },
  { key: 'managerPercent', label: '% менеджера' },
  { key: 'surveyorPercent', label: '% замерщика' },
  { key: 'brigadierPercent', label: '% бригадира' },
  { key: 'minPrepaidPercent', label: 'Мин. предоплата, %' },
] as const satisfies ReadonlyArray<{ key: keyof SalaryCategoryRatesValues; label: string }>;

type RateKey = (typeof RATE_FIELDS)[number]['key'];
type RateForm = Record<RateKey, string>;

interface CategoryFormState extends RateForm {
  code: string;
  name: string;
  sortOrder: string;
  isActive: boolean;
}

const EMPTY_FORM: CategoryFormState = {
  code: '',
  name: '',
  vsPercent: '10',
  splitSign: '0.5',
  splitClose: '0.5',
  managerPercent: '3',
  surveyorPercent: '3',
  brigadierPercent: '3',
  minPrepaidPercent: '0',
  sortOrder: '100',
  isActive: true,
};

/** Второй экран модалки: правка существующего периода ставок или добавление нового. */
type PeriodView = {
  /** null — добавление нового периода. */
  periodId: string | null;
  dateFrom: string;
  dateTo: string;
};

function ratesFromCategory(category: SalaryCategory): RateForm {
  return Object.fromEntries(RATE_FIELDS.map(({ key }) => [key, String(category[key])])) as RateForm;
}

function ratesFromPeriod(period: SalaryCategoryRatesPeriod): RateForm {
  return Object.fromEntries(RATE_FIELDS.map(({ key }) => [key, String(period[key])])) as RateForm;
}

/** Ставки периода одной строкой — для списка истории. */
function describeRates(period: SalaryCategoryRatesValues): string {
  return [
    `мен. ${formatPercent(period.managerPercent)}`,
    `зам. ${formatPercent(period.surveyorPercent)}`,
    `ВС ${formatPercent(period.vsPercent)}`,
    `бриг. ${formatPercent(period.brigadierPercent)}`,
    `сплит ${period.splitSign} / ${percent0(period.splitClose)}`,
    `предоплата ${percent0(period.minPrepaidPercent)}%`,
  ].join(' · ');
}

function percent0(value: number): string {
  return value.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
}

/**
 * Модалка создания/правки направления договоров: справочные поля и ставки (у нового
 * направления — первый период, у существующего — «применить с даты»), история ставок.
 */
export function SalaryCategoryModal({
  isOpen,
  onClose,
  category,
  saving,
  ratesSaving,
  todayIso,
  onSubmit,
  onSaveRatesPeriod,
  onDeleteRatePeriod,
}: SalaryCategoryModalProps) {
  const [form, setForm] = useState<CategoryFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [periodView, setPeriodView] = useState<PeriodView | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    setHistoryOpen(false);
    setPeriodView(null);
    setForm(
      category
        ? {
            ...ratesFromCategory(category),
            code: category.code,
            name: category.name,
            sortOrder: String(category.sortOrder),
            isActive: category.isActive,
          }
        : EMPTY_FORM
    );
  }, [isOpen, category]);

  const patch = (update: Partial<CategoryFormState>) => setForm((f) => ({ ...f, ...update }));

  const parseRates = useCallback((): SalaryCategoryRatesValues | null => {
    const rates = {} as Record<RateKey, number>;
    for (const { key } of RATE_FIELDS) {
      const value = parseDecimal(form[key]);
      if (value === null || value < 0) return null;
      rates[key] = value;
    }
    if ((rates.splitSign as number) > 1 || (rates.splitClose as number) > 1) return null;
    return rates;
  }, [form]);

  const handleSubmit = () => {
    if (!category && !form.code.trim()) {
      setFormError('Укажите код направления (например, WINDOWS)');
      return;
    }
    if (!form.name.trim()) {
      setFormError('Укажите название направления');
      return;
    }
    const rates = parseRates();
    const sortOrder = parseDecimal(form.sortOrder);
    if (!rates || sortOrder === null || sortOrder < 0) {
      setFormError('Все ставки должны быть неотрицательными числами, доли сплита — не больше 1');
      return;
    }
    onSubmit({
      code: category ? undefined : form.code.trim().toUpperCase(),
      name: form.name.trim(),
      isActive: form.isActive,
      sortOrder,
      rates,
    });
  };

  // --- Второй экран: период ставок ---

  const periodPreview = useMemo(() => {
    if (!category || !periodView) return { error: 'Период не выбран' };
    const { dateFrom, dateTo, periodId } = periodView;
    if (dateFrom && !isValidIsoDate(dateFrom)) return { error: 'Укажите корректную дату начала' };
    if (dateTo && !isValidIsoDate(dateTo)) return { error: 'Укажите корректную дату окончания' };
    if (dateFrom && dateTo && dateTo < dateFrom)
      return { error: 'Дата окончания раньше даты начала' };
    const rates = parseRates();
    if (!rates)
      return {
        error: 'Все ставки должны быть неотрицательными числами, доли сплита — не больше 1',
      };
    const draft: SalaryCategoryRatesPeriod = {
      id: periodId ?? 'new',
      dateFrom: dateFrom || null,
      dateTo: dateTo || null,
      ...rates,
    };
    const next = periodId
      ? category.ratePeriods.map((item) => (item.id === periodId ? draft : item))
      : [...category.ratePeriods, draft];
    const chainError = validateContinuousChain(next);
    if (chainError) return { error: chainError };
    return {
      next,
      affectsPast: periodsAffectPast(
        category.ratePeriods,
        next,
        getMoscowTodayIso(),
        pickCategoryRateValues,
        { includeToday: false }
      ),
    };
  }, [category, periodView, parseRates]);

  /** Возврат на основной экран: поля ставок снова показывают действующие ставки. */
  const backToMain = () => {
    if (category) setForm((f) => ({ ...f, ...ratesFromCategory(category) }));
    setPeriodView(null);
    setFormError(null);
  };

  const handleSavePeriod = async () => {
    if (!category || ratesSaving || periodPreview.error || !periodPreview.next) return;
    const ok = await onSaveRatesPeriod(periodPreview.next);
    if (ok) backToMain();
  };

  const openPeriodView = (period: SalaryCategoryRatesPeriod | null) => {
    setFormError(null);
    setPeriodView({
      periodId: period?.id ?? null,
      dateFrom: period?.dateFrom ?? '',
      dateTo: period?.dateTo ?? '',
    });
    if (period) setForm((f) => ({ ...f, ...ratesFromPeriod(period) }));
  };

  const rateInputs = (idPrefix: string) =>
    RATE_FIELDS.map(({ key, label }) => (
      <div data-modal-form-group key={key}>
        <label htmlFor={`${idPrefix}_${key}`}>{label}</label>
        <input
          id={`${idPrefix}_${key}`}
          type="text"
          inputMode="decimal"
          value={form[key]}
          onChange={(e) => patch({ [key]: e.target.value } as Partial<CategoryFormState>)}
          disabled={saving || ratesSaving}
        />
      </div>
    ));

  if (periodView && category) {
    return (
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={
          periodView.periodId
            ? `Ставки «${category.name}» — период`
            : `Ставки «${category.name}» — новый период`
        }
        size="md"
        showCloseButton
        compactOnMobile
      >
        <div data-modal-form data-modal-density="compact">
          <p data-modal-form-hint>
            Ставка берётся на дату события договора: заключение, закрытие или доп. соглашение.
            Периоды идут вплотную друг к другу, последний — бессрочный.
          </p>

          <PeriodDatesInputs
            range={periodView}
            onChange={(patch) =>
              setPeriodView((current) => (current ? { ...current, ...patch } : current))
            }
            disabled={ratesSaving}
            idPrefix="category_rates_period"
          />

          <div data-modal-form-grid>{rateInputs('category_rates')}</div>

          {periodPreview.affectsPast ? (
            <p className={periodStyles.warning}>
              Изменение затрагивает прошедшие периоды: расчёт з/п за них будет пересчитан.
            </p>
          ) : null}
          {periodPreview.error ? <p className={periodStyles.error}>{periodPreview.error}</p> : null}

          <div data-modal-form-actions>
            <button
              type="button"
              data-modal-btn="secondary"
              onClick={backToMain}
              disabled={ratesSaving}
            >
              Назад
            </button>
            <button
              type="button"
              data-admin-mutation
              data-modal-btn="primary"
              disabled={ratesSaving || Boolean(periodPreview.error)}
              onClick={() => void handleSavePeriod()}
            >
              {ratesSaving
                ? 'Сохранение…'
                : periodPreview.affectsPast
                  ? 'Сохранить и пересчитать'
                  : 'Сохранить'}
            </button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={category ? `Направление «${category.name}»` : 'Новое направление'}
      size="md"
      showCloseButton
      compactOnMobile
    >
      <div data-modal-form data-modal-density="compact">
        <p data-modal-form-hint>
          Ставки направления применяются ко всем договорам этого направления на дату события
          (заключение, закрытие, доп. соглашение). Приоритет переопределений: договор → офис →
          направление. Сплит — доля ставки при заключении и при закрытии (сумма долей обычно 1).
          {category
            ? ' Изменённые ставки применяются с даты — прошлые периоды не пересчитываются.'
            : ''}
        </p>

        <div data-modal-form-grid>
          {!category ? (
            <div data-modal-form-group>
              <label htmlFor="salary_category_code">Код *</label>
              <input
                id="salary_category_code"
                type="text"
                placeholder="WINDOWS"
                value={form.code}
                onChange={(e) => patch({ code: e.target.value })}
                disabled={saving}
                maxLength={50}
              />
            </div>
          ) : null}

          <div data-modal-form-group>
            <label htmlFor="salary_category_name">Название *</label>
            <input
              id="salary_category_name"
              type="text"
              placeholder="Окна"
              value={form.name}
              onChange={(e) => patch({ name: e.target.value })}
              disabled={saving}
              maxLength={100}
            />
          </div>

          {rateInputs('salary_category')}

          <div data-modal-form-group>
            <label htmlFor="salary_category_sort">Порядок сортировки</label>
            <input
              id="salary_category_sort"
              type="text"
              inputMode="numeric"
              value={form.sortOrder}
              onChange={(e) => patch({ sortOrder: e.target.value })}
              disabled={saving}
            />
          </div>
        </div>

        <label className={styles.formCheckbox}>
          <input
            type="checkbox"
            checked={form.isActive}
            onChange={(e) => patch({ isActive: e.target.checked })}
            disabled={saving}
          />
          Направление активно (доступно в договорах и фильтрах)
        </label>

        {category ? (
          <div className={periodStyles.wrap}>
            <button
              type="button"
              className={styles.addRuleBtn}
              onClick={() => setHistoryOpen((open) => !open)}
              disabled={saving || ratesSaving}
            >
              {historyOpen
                ? 'Скрыть историю ставок'
                : `История ставок (${category.ratePeriods.length})`}
            </button>
            {historyOpen ? (
              <>
                <EffectivePeriodsList
                  periods={category.ratePeriods}
                  todayIso={todayIso}
                  continuous
                  renderValue={describeRates}
                  onEdit={(period) => openPeriodView(period)}
                  onDelete={onDeleteRatePeriod}
                  busy={saving || ratesSaving}
                />
                <div>
                  <button
                    type="button"
                    data-admin-mutation
                    className={styles.addRuleBtn}
                    onClick={() => openPeriodView(null)}
                    disabled={saving || ratesSaving}
                  >
                    + Добавить период ставок
                  </button>
                </div>
              </>
            ) : null}
          </div>
        ) : null}

        {formError ? <p data-modal-form-error>{formError}</p> : null}

        <div data-modal-form-actions>
          <button type="button" data-modal-btn="secondary" onClick={onClose} disabled={saving}>
            Отмена
          </button>
          <button
            type="button"
            data-admin-mutation
            data-modal-btn="primary"
            onClick={handleSubmit}
            disabled={saving}
          >
            {saving ? 'Сохранение…' : category ? 'Сохранить' : 'Добавить'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
