'use client';

import type { ReactNode } from 'react';

import type { SalaryGlobalParamsValues } from '@/shared/api/accounting/admin-salary';

import styles from './SalaryPage.module.css';
import { parseDecimal } from './salary-page.constants';

/** Строковая форма общих параметров расчёта (числа — как введены, флаги — boolean). */
export type GlobalParamsFormState = {
  taxPercent: string;
  /** Контролировать режим работы (удержания из оклада). */
  workModeEnforced: boolean;
  /** Удержание из оклада за каждое опоздание/ранний уход, ₽. */
  workModePenaltyRub: string;
  /** Учитывать автозакрытия (удержания из оклада за автозакрытые дни). */
  autoCloseEnforced: boolean;
  /** Удержание из оклада за каждое автозакрытие рабочего дня, ₽. */
  autoClosePenaltyRub: string;
  /** Начислять премию «QR + Н» (терминал < 50% продаж месяца). */
  cashQrBonusEnforced: boolean;
  /** Премия «QR + Н»: процент от не терминальных продаж месяца, %. */
  cashQrBonusPercent: string;
  /** Учитывать прогулы (удержание дневной доли оклада за прогул). */
  truancyEnforced: boolean;
  /** Премии за места по итогам продаж месяца, ₽. */
  salesBonusFirstPlace: string;
  salesBonusSecondPlace: string;
  salesBonusThirdPlace: string;
  /** Минимальный уровень продаж менеджера для права на премию, ₽. */
  salesBonusMinSales: string;
  /** «Материалы» (оплаты журнала ДП): % менеджера от суммы оплаты. */
  materialsManagerPercent: string;
  /** «Материалы»: % ведущего специалиста от суммы оплаты. */
  materialsVsPercent: string;
  /** «Материалы»: удерживать налог из фонда ВС (по умолчанию налог не применяется). */
  materialsTaxEnforced: boolean;
};

type Patch = (patch: Partial<GlobalParamsFormState>) => void;

type FieldsProps = {
  form: GlobalParamsFormState;
  onChange: Patch;
  disabled?: boolean;
  /** Уникальный префикс id полей (несколько форм на странице). */
  idPrefix?: string;
};

/** Форма общих параметров из значений периода. */
export function globalParamsFormFromValues(
  values: SalaryGlobalParamsValues
): GlobalParamsFormState {
  return {
    taxPercent: String(values.taxPercent),
    workModeEnforced: values.workModeEnforced,
    workModePenaltyRub: String(values.workModePenaltyRub),
    autoCloseEnforced: values.autoCloseEnforced,
    autoClosePenaltyRub: String(values.autoClosePenaltyRub),
    cashQrBonusEnforced: values.cashQrBonusEnforced,
    cashQrBonusPercent: String(values.cashQrBonusPercent),
    truancyEnforced: values.truancyEnforced,
    salesBonusFirstPlace: String(values.salesBonusFirstPlace),
    salesBonusSecondPlace: String(values.salesBonusSecondPlace),
    salesBonusThirdPlace: String(values.salesBonusThirdPlace),
    salesBonusMinSales: String(values.salesBonusMinSales),
    materialsManagerPercent: String(values.materialsManagerPercent),
    materialsVsPercent: String(values.materialsVsPercent),
    materialsTaxEnforced: values.materialsTaxEnforced,
  };
}

/** Значения периода из формы; null — если какое-то поле не число. */
export function globalParamsValuesFromForm(
  form: GlobalParamsFormState
): SalaryGlobalParamsValues | null {
  const numbers = {
    taxPercent: parseDecimal(form.taxPercent),
    workModePenaltyRub: parseDecimal(form.workModePenaltyRub),
    autoClosePenaltyRub: parseDecimal(form.autoClosePenaltyRub),
    cashQrBonusPercent: parseDecimal(form.cashQrBonusPercent),
    salesBonusFirstPlace: parseDecimal(form.salesBonusFirstPlace),
    salesBonusSecondPlace: parseDecimal(form.salesBonusSecondPlace),
    salesBonusThirdPlace: parseDecimal(form.salesBonusThirdPlace),
    salesBonusMinSales: parseDecimal(form.salesBonusMinSales),
    materialsManagerPercent: parseDecimal(form.materialsManagerPercent),
    materialsVsPercent: parseDecimal(form.materialsVsPercent),
  };
  if (Object.values(numbers).some((value) => value === null || value < 0)) return null;
  return {
    taxPercent: numbers.taxPercent!,
    workModeEnforced: form.workModeEnforced,
    workModePenaltyRub: numbers.workModePenaltyRub!,
    autoCloseEnforced: form.autoCloseEnforced,
    autoClosePenaltyRub: numbers.autoClosePenaltyRub!,
    cashQrBonusEnforced: form.cashQrBonusEnforced,
    cashQrBonusPercent: numbers.cashQrBonusPercent!,
    truancyEnforced: form.truancyEnforced,
    salesBonusFirstPlace: numbers.salesBonusFirstPlace!,
    salesBonusSecondPlace: numbers.salesBonusSecondPlace!,
    salesBonusThirdPlace: numbers.salesBonusThirdPlace!,
    salesBonusMinSales: numbers.salesBonusMinSales!,
    materialsManagerPercent: numbers.materialsManagerPercent!,
    materialsVsPercent: numbers.materialsVsPercent!,
    materialsTaxEnforced: form.materialsTaxEnforced,
  };
}

/** Поля формы (без id и границ) — для сравнения периодов и отправки в API. */
export function pickGlobalParamFields(form: GlobalParamsFormState): GlobalParamsFormState {
  const {
    taxPercent,
    workModeEnforced,
    workModePenaltyRub,
    autoCloseEnforced,
    autoClosePenaltyRub,
    cashQrBonusEnforced,
    cashQrBonusPercent,
    truancyEnforced,
    salesBonusFirstPlace,
    salesBonusSecondPlace,
    salesBonusThirdPlace,
    salesBonusMinSales,
    materialsManagerPercent,
    materialsVsPercent,
    materialsTaxEnforced,
  } = form;
  return {
    taxPercent,
    workModeEnforced,
    workModePenaltyRub,
    autoCloseEnforced,
    autoClosePenaltyRub,
    cashQrBonusEnforced,
    cashQrBonusPercent,
    truancyEnforced,
    salesBonusFirstPlace,
    salesBonusSecondPlace,
    salesBonusThirdPlace,
    salesBonusMinSales,
    materialsManagerPercent,
    materialsVsPercent,
    materialsTaxEnforced,
  };
}

type ParamValue = number | boolean;

/** Краткое описание изменившихся полей между двумя версиями параметров. */
export function describeGlobalParamsDiff(
  previous: SalaryGlobalParamsValues,
  next: SalaryGlobalParamsValues
): string[] {
  const labels: Array<[keyof SalaryGlobalParamsValues, string, (value: ParamValue) => string]> = [
    ['taxPercent', 'налог', (v) => `${v}%`],
    ['workModeEnforced', 'контроль режима', (v) => (v ? 'вкл' : 'выкл')],
    ['workModePenaltyRub', 'удержание за опоздание', (v) => `${v} ₽`],
    ['autoCloseEnforced', 'учёт автозакрытий', (v) => (v ? 'вкл' : 'выкл')],
    ['autoClosePenaltyRub', 'удержание за автозакрытие', (v) => `${v} ₽`],
    ['cashQrBonusEnforced', 'премия «QR + Н»', (v) => (v ? 'вкл' : 'выкл')],
    ['cashQrBonusPercent', '% «QR + Н»', (v) => `${v}%`],
    ['truancyEnforced', 'учёт прогулов', (v) => (v ? 'вкл' : 'выкл')],
    ['salesBonusFirstPlace', '1 место', (v) => `${v} ₽`],
    ['salesBonusSecondPlace', '2 место', (v) => `${v} ₽`],
    ['salesBonusThirdPlace', '3 место', (v) => `${v} ₽`],
    ['salesBonusMinSales', 'мин. продажи для премии', (v) => `${v} ₽`],
    ['materialsManagerPercent', '% менеджера «Материалы»', (v) => `${v}%`],
    ['materialsVsPercent', '% ВС «Материалы»', (v) => `${v}%`],
    [
      'materialsTaxEnforced',
      'налог на «Материалы»',
      (v) => (v ? 'удерживается' : 'не удерживается'),
    ],
  ];
  const changes: string[] = [];
  for (const [key, label, format] of labels) {
    const before = previous[key];
    const after = next[key];
    if (before !== after) {
      changes.push(`${label}: ${format(before)} → ${format(after)}`);
    }
  }
  return changes;
}

/** Какие поля отличаются у периода от предыдущей версии (для списка истории). */
export function describeGlobalParamsChanges(
  period: SalaryGlobalParamsValues,
  previous: SalaryGlobalParamsValues | null
): ReactNode {
  if (!previous) {
    return `налог ${period.taxPercent}%, 1 место ${period.salesBonusFirstPlace} ₽, «QR + Н» ${period.cashQrBonusPercent}%`;
  }
  const changes = describeGlobalParamsDiff(previous, period);
  return changes.length > 0 ? changes.join(', ') : 'без изменений значений';
}

function numberField(
  id: string,
  label: string,
  value: string,
  onChange: Patch,
  key: keyof GlobalParamsFormState,
  disabled?: boolean
) {
  return (
    <label className={styles.settingsField}>
      <span>{label}</span>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange({ [key]: e.target.value } as Partial<GlobalParamsFormState>)}
        disabled={disabled}
      />
    </label>
  );
}

/** «Общие параметры»: налог из фондов. */
export function TaxField({ form, onChange, disabled, idPrefix = 'gp' }: FieldsProps) {
  return (
    <div className={styles.settingsGridNumbers}>
      {numberField(
        `${idPrefix}_tax`,
        'Налог из фондов, %',
        form.taxPercent,
        onChange,
        'taxPercent',
        disabled
      )}
    </div>
  );
}

/** «Контроль дисциплины»: удержания из оклада за режим работы, автозакрытия и прогулы. */
export function DisciplineFields({ form, onChange, disabled }: FieldsProps) {
  return (
    <>
      <label className={styles.settingsCheckbox}>
        <input
          type="checkbox"
          checked={form.workModeEnforced}
          onChange={(e) => onChange({ workModeEnforced: e.target.checked })}
          disabled={disabled}
        />
        <span>
          Контролировать режим работы — за каждое опоздание или убытие раньше графика (сверх
          согласованных 10 минут) оклад сотрудника уменьшается на{' '}
          <input
            type="text"
            inputMode="decimal"
            className={styles.inlineAmountInput}
            value={form.workModePenaltyRub}
            onChange={(e) => onChange({ workModePenaltyRub: e.target.value })}
            disabled={disabled}
            aria-label="Удержание за опоздание или ранний уход, ₽"
            title="Удержание за опоздание или ранний уход, ₽"
          />{' '}
          ₽
        </span>
      </label>
      <label className={styles.settingsCheckbox}>
        <input
          type="checkbox"
          checked={form.autoCloseEnforced}
          onChange={(e) => onChange({ autoCloseEnforced: e.target.checked })}
          disabled={disabled}
        />
        <span>
          Учитывать автозакрытия — за каждый рабочий день, закрытый автоматически по истечении срока
          (сотрудник не закрыл день сам), оклад сотрудника уменьшается на{' '}
          <input
            type="text"
            inputMode="decimal"
            className={styles.inlineAmountInput}
            value={form.autoClosePenaltyRub}
            onChange={(e) => onChange({ autoClosePenaltyRub: e.target.value })}
            disabled={disabled}
            aria-label="Удержание за автозакрытие рабочего дня, ₽"
            title="Удержание за автозакрытие рабочего дня, ₽"
          />{' '}
          ₽
        </span>
      </label>
      <label className={styles.settingsCheckbox}>
        <input
          type="checkbox"
          checked={form.truancyEnforced}
          onChange={(e) => onChange({ truancyEnforced: e.target.checked })}
          disabled={disabled}
        />
        <span>
          Учитывать прогулы — за каждый прогул (рабочий день по графику без явки и без
          согласованного выходного) из оклада удерживается дневная доля
        </span>
      </label>
    </>
  );
}

/** «Премии по итогам продаж»: места за месяц и «QR + Н». */
export function SalesBonusFields({ form, onChange, disabled, idPrefix = 'gp' }: FieldsProps) {
  return (
    <>
      <h3 className={styles.settingsSubTitle}>За места по итогам месяца (журнал ДП)</h3>
      <p className={styles.mutedCell}>
        Менеджерам по итогам продаж за полностью завершённые месяцы; при продажах ниже минимума
        премия не начисляется.
      </p>
      <div className={styles.settingsGridNumbers}>
        {numberField(
          `${idPrefix}_place1`,
          '1 место, ₽',
          form.salesBonusFirstPlace,
          onChange,
          'salesBonusFirstPlace',
          disabled
        )}
        {numberField(
          `${idPrefix}_place2`,
          '2 место, ₽',
          form.salesBonusSecondPlace,
          onChange,
          'salesBonusSecondPlace',
          disabled
        )}
        {numberField(
          `${idPrefix}_place3`,
          '3 место, ₽',
          form.salesBonusThirdPlace,
          onChange,
          'salesBonusThirdPlace',
          disabled
        )}
        {numberField(
          `${idPrefix}_min_sales`,
          'Мин. продажи для премии, ₽',
          form.salesBonusMinSales,
          onChange,
          'salesBonusMinSales',
          disabled
        )}
      </div>
      <h3 className={styles.settingsSubTitle}>«QR + Н»</h3>
      <label className={styles.settingsCheckbox}>
        <input
          type="checkbox"
          checked={form.cashQrBonusEnforced}
          onChange={(e) => onChange({ cashQrBonusEnforced: e.target.checked })}
          disabled={disabled}
        />
        <span>
          Начислять премию — если за месяц терминал дал менее 50% продаж, менеджер получает{' '}
          <input
            type="text"
            inputMode="decimal"
            className={styles.inlineAmountInput}
            value={form.cashQrBonusPercent}
            onChange={(e) => onChange({ cashQrBonusPercent: e.target.value })}
            disabled={disabled}
            aria-label="Процент премии «QR + Н»"
            title="Процент от не терминальных продаж месяца"
          />{' '}
          % от остальных продаж (наличные, QR, счёт, перевод на ЛК, банк-приложение)
        </span>
      </label>
    </>
  );
}

/** «Материалы»: з/п менеджеру и ведущему специалисту с оплат журнала ДП. */
export function MaterialsFields({ form, onChange, disabled, idPrefix = 'gp' }: FieldsProps) {
  return (
    <>
      <div className={styles.settingsGridNumbers}>
        {numberField(
          `${idPrefix}_materials_manager`,
          '% менеджера от суммы оплаты',
          form.materialsManagerPercent,
          onChange,
          'materialsManagerPercent',
          disabled
        )}
        {numberField(
          `${idPrefix}_materials_vs`,
          '% ВС от суммы оплаты',
          form.materialsVsPercent,
          onChange,
          'materialsVsPercent',
          disabled
        )}
      </div>
      <label className={styles.settingsCheckbox}>
        <input
          type="checkbox"
          checked={form.materialsTaxEnforced}
          onChange={(e) => onChange({ materialsTaxEnforced: e.target.checked })}
          disabled={disabled}
        />
        <span>
          Удерживать налог из фонда ВС «Материалов» (по умолчанию налог к «Материалам» не
          применяется)
        </span>
      </label>
    </>
  );
}

/** Все поля общих параметров подряд — для модалки правки периода. */
export function GlobalParamsFields(props: FieldsProps) {
  return (
    <>
      <TaxField {...props} />
      <DisciplineFields {...props} />
      <SalesBonusFields {...props} />
      <MaterialsFields {...props} />
    </>
  );
}
