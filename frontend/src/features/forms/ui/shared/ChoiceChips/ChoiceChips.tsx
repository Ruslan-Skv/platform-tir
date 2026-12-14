import React from 'react';

import styles from './ChoiceChips.module.css';

export interface ChoiceChipsOption {
  value: string;
  /** Содержимое пилюли (например «ср» над «17 дек») */
  content: React.ReactNode;
  /** Название для скринридера, когда содержимое — сокращения («среда, 17 декабря») */
  ariaLabel?: string;
}

export interface ChoiceChipsProps {
  name: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly ChoiceChipsOption[];
  /** Название группы для скринридера */
  label: string;
  /** Повторный клик (или пробел на клавиатуре) по выбранной пилюле снимает выбор */
  clearable?: boolean;
  /** Доп. класс (например перестроить ряд под другое число вариантов) */
  className?: string;
}

/** Один из нескольких вариантов пилюлями в ряд — вместо выпадающего списка. */
export const ChoiceChips: React.FC<ChoiceChipsProps> = ({
  name,
  value,
  onChange,
  options,
  label,
  clearable = false,
  className,
}) => (
  <div
    className={`${styles.chips}${className ? ` ${className}` : ''}`}
    role="radiogroup"
    aria-label={label}
  >
    {options.map((option) => {
      const checked = option.value === value;
      return (
        <label key={option.value} className={styles.chip} data-active={checked || undefined}>
          <input
            type="radio"
            className={styles.input}
            name={name}
            value={option.value}
            checked={checked}
            aria-label={option.ariaLabel}
            onChange={() => onChange(option.value)}
            // У уже отмеченной радиокнопки change не приходит — снимаем выбор по тому же клику
            // (onChange React вызывает тоже по click, раньше этого обработчика)
            onClick={clearable && checked ? () => onChange('') : undefined}
          />
          <span className={styles.content}>{option.content}</span>
        </label>
      );
    })}
  </div>
);
