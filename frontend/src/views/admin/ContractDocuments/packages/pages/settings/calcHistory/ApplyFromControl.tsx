'use client';

import panelStyles from '../SettingsPanels.module.css';
import { type ApplyFromMode, applyFromDateMinIso } from './applyFromDate';

export const APPLY_FROM_NOW_LABEL = 'с момента сохранения';

type ApplyFromControlProps = {
  /** Имя группы радиокнопок — своё у каждой вкладки. */
  name: string;
  mode: ApplyFromMode;
  /** «ГГГГ-ММ-ДД» — как отдаёт поле типа date. */
  dateInput: string;
  disabled?: boolean;
  /** Предупреждение, когда сохранение заменит уже запланированные изменения. */
  notice?: React.ReactNode;
  onModeChange: (mode: ApplyFromMode) => void;
  onDateChange: (value: string) => void;
};

/**
 * «Применять: с момента сохранения / с даты» — с какого момента действуют сохраняемые
 * настройки расчётов. Прошедшую дату выбрать нельзя: настройки не меняются задним числом.
 */
export function ApplyFromControl({
  name,
  mode,
  dateInput,
  disabled,
  notice,
  onModeChange,
  onDateChange,
}: ApplyFromControlProps) {
  const dateDisabled = disabled || mode !== 'date';
  return (
    <div className={panelStyles.applyFrom} data-testid={`${name}_control`}>
      <div className={panelStyles.applyFromOptions}>
        <span className={panelStyles.applyFromLabel}>Применять:</span>
        <label className={panelStyles.applyFromOption}>
          <input
            type="radio"
            name={name}
            checked={mode === 'now'}
            disabled={disabled}
            onChange={() => onModeChange('now')}
          />
          с момента сохранения
        </label>
        <label className={panelStyles.applyFromOption}>
          <input
            type="radio"
            name={name}
            checked={mode === 'date'}
            disabled={disabled}
            onChange={() => onModeChange('date')}
          />
          с даты
        </label>
        <input
          className={panelStyles.applyFromDate}
          type="date"
          min={applyFromDateMinIso()}
          value={dateInput}
          disabled={dateDisabled}
          aria-label="Дата, с которой применить изменения"
          data-testid={`${name}_date`}
          onChange={(e) => onDateChange(e.target.value)}
        />
      </div>
      <p className={panelStyles.panelHint}>
        Договоры, подписанные до этого момента, остаются по прежним значениям: смена настроек не
        меняет заключённые договоры, оплаты по ним и зарплаты.
      </p>
      {notice ?? null}
    </div>
  );
}
