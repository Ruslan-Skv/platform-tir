'use client';

import { type ReactNode, useEffect, useState } from 'react';

import styles from './PhotoTemplatePage.module.css';

/** Блок настроек с заголовком и кнопками справа от него. */
export function Panel({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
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
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.field}>
      <span className={styles.fieldLabel}>{label}</span>
      {children}
      {hint && <span className={styles.fieldHint}>{hint}</span>}
    </div>
  );
}

export interface NumberFieldProps {
  label: string;
  value: number;
  onCommit: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  hint?: ReactNode;
}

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
    <Field label={label} hint={hint}>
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

export interface ColorFieldProps {
  label: string;
  value: string;
  onChange: (color: string) => void;
  disabled?: boolean;
  /** Кнопка «взять с макета»: показывается, когда передан onPick */
  onPick?: () => void;
  picking?: boolean;
}

export function ColorField({
  label,
  value,
  onChange,
  disabled = false,
  onPick,
  picking = false,
}: ColorFieldProps) {
  return (
    <Field label={label}>
      <div className={styles.colorRow}>
        <input
          type="color"
          className={styles.colorInput}
          value={value}
          disabled={disabled}
          aria-label={label}
          onChange={(event) => onChange(event.target.value)}
        />
        <span className={styles.fieldLabel}>{value}</span>
        {onPick && (
          <button type="button" className={styles.button} disabled={disabled} onClick={onPick}>
            {picking ? 'Кликните по макету…' : 'Взять с макета'}
          </button>
        )}
      </div>
    </Field>
  );
}

export function ToggleField({
  label,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className={styles.checkLabel}>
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

export function SelectField({
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string;
  value: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <Field label={label}>
      <select
        className={styles.select}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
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

export function Row({ children }: { children: ReactNode }) {
  return <div className={styles.row}>{children}</div>;
}
