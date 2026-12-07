'use client';

import { type ReactNode, useEffect, useState } from 'react';

import styles from './EditorFields.module.css';

export interface PanelProps {
  title: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
}

/** Блок настроек с заголовком и кнопками справа от него. */
export function Panel({ title, aside, children }: PanelProps) {
  return (
    <section className={styles.panel}>
      <header className={styles.panelHeader}>
        <h2 className={styles.panelTitle}>{title}</h2>
        {aside && <div className={styles.panelAside}>{aside}</div>}
      </header>
      <div className={styles.panelBody}>{children}</div>
    </section>
  );
}

export function Field({
  label,
  hint,
  full = false,
  title,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  /** Занимает всю строку раскладки */
  full?: boolean;
  /** Подсказка при наведении на всё поле — и на подпись, и на элемент ввода */
  title?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={[styles.field, full ? styles.growFull : ''].filter(Boolean).join(' ')}
      title={title}
    >
      <span className={styles.fieldLabel}>{label}</span>
      {children}
      {hint && <span className={styles.fieldHint}>{hint}</span>}
    </div>
  );
}

export function Row({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={[styles.row, className].filter(Boolean).join(' ')}>{children}</div>;
}

export function SubTitle({ children }: { children: ReactNode }) {
  return <p className={styles.subTitle}>{children}</p>;
}

export function Divider() {
  return <hr className={styles.divider} />;
}

export interface TextFieldProps {
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  hint?: ReactNode;
  full?: boolean;
  title?: string;
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  disabled = false,
  hint,
  full = false,
  title,
}: TextFieldProps) {
  return (
    <Field label={label} hint={hint} full={full} title={title}>
      <input
        type="text"
        className={styles.input}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

export interface TextAreaFieldProps {
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
  /** Подсказка при наведении на всё поле */
  title?: string;
}

export function TextAreaField({
  label,
  value,
  onChange,
  rows = 3,
  placeholder,
  title,
}: TextAreaFieldProps) {
  return (
    <Field label={label} full title={title}>
      <textarea
        className={styles.textarea}
        value={value}
        rows={rows}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

export interface NumberFieldProps {
  label: ReactNode;
  value: number;
  onCommit: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  hint?: ReactNode;
  /** Своё описание; по умолчанию — как применяется значение */
  title?: string;
}

/** Как применяется значение в числовом поле — подсказка по умолчанию при наведении. */
export const NUMBER_FIELD_TITLE =
  'Числовое поле: значение применяется по Enter или при уходе из поля';

/** Числовое поле: значение уходит наверх при потере фокуса или Enter, а не на каждый нажатый символ. */
export function NumberField({
  label,
  value,
  onCommit,
  min,
  max,
  step = 1,
  disabled = false,
  hint,
  title,
}: NumberFieldProps) {
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setText(String(value));
  }, [value, focused]);

  const commit = () => {
    const next = Number(text.replace(',', '.'));
    if (text.trim() !== '' && Number.isFinite(next) && next !== value) onCommit(next);
    else setText(String(value));
  };

  return (
    <Field label={label} hint={hint} title={title ?? NUMBER_FIELD_TITLE}>
      <input
        type="number"
        className={styles.input}
        value={text}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(event) => setText(event.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          commit();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit();
          if (event.key === 'Escape') setText(String(value));
        }}
      />
    </Field>
  );
}

export interface RangeFieldProps {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** Подпись текущего значения; по умолчанию — само число */
  format?: (value: number) => string;
  onChange: (value: number) => void;
  disabled?: boolean;
  /** Своё описание; по умолчанию — что значение меняется сразу */
  title?: string;
}

/** Ползунок: меняет значение сразу, во время движения. */
export function RangeField({
  label,
  value,
  min,
  max,
  step = 1,
  format,
  onChange,
  disabled = false,
  title = 'Ползунок: значение меняется сразу, во время движения',
}: RangeFieldProps) {
  return (
    <Field label={label} title={title}>
      <div className={styles.rangeRow}>
        <input
          type="range"
          className={styles.range}
          value={value}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          aria-label={typeof label === 'string' ? label : undefined}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <span className={styles.rangeValue}>{format ? format(value) : value}</span>
      </div>
    </Field>
  );
}

export interface ColorFieldProps {
  label: ReactNode;
  /** '#rrggbb' */
  value: string;
  onChange: (color: string) => void;
  disabled?: boolean;
  /** Кнопка «взять с холста»: показывается, когда передан onPick */
  onPick?: () => void;
  picking?: boolean;
  title?: string;
}

export function ColorField({
  label,
  value,
  onChange,
  disabled = false,
  onPick,
  picking = false,
  title,
}: ColorFieldProps) {
  return (
    <Field label={label} title={title}>
      <div className={styles.colorRow}>
        <input
          type="color"
          className={styles.colorInput}
          value={value}
          disabled={disabled}
          aria-label={typeof label === 'string' ? label : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
        <span className={styles.colorValue}>{value}</span>
        {onPick && (
          <button
            type="button"
            className={styles.button}
            disabled={disabled}
            title="Пипетка: взять цвет с холста. Включите и кликните по нужному месту шаблона"
            onClick={onPick}
          >
            {picking ? 'Кликните по холсту…' : 'Пипетка'}
          </button>
        )}
      </div>
    </Field>
  );
}

export interface SelectFieldProps<T extends string> {
  label: ReactNode;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (value: T) => void;
  disabled?: boolean;
  hint?: ReactNode;
  /** Подсказка при наведении; по умолчанию — подсказка или подпись поля */
  title?: string;
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled = false,
  hint,
  title,
}: SelectFieldProps<T>) {
  return (
    <Field label={label} hint={hint} title={title ?? (typeof hint === 'string' ? hint : undefined)}>
      <select
        className={styles.select}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value as T)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function ToggleField({
  label,
  checked,
  onChange,
  disabled = false,
  title,
}: {
  label: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** Подсказка при наведении на переключатель */
  title?: string;
}) {
  return (
    <label className={styles.checkLabel} title={title}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}
