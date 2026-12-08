'use client';

import { type ReactNode, useEffect, useState } from 'react';

import { parseHexColor, rgbToHex } from '@/features/photo-template/lib/color-utils';

import styles from './editor-ui.module.css';

export function Section({
  title,
  aside,
  children,
}: {
  title: ReactNode;
  /** Кнопки справа от заголовка */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={styles.section}>
      {title !== '' && (
        <header className={styles.sectionHeader}>
          <h3 className={styles.sectionTitle}>{title}</h3>
          {aside && <div className={styles.sectionAside}>{aside}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

/** Пояснение мелким текстом под элементами. */
export function HelpText({ children }: { children: ReactNode }) {
  return <p className={styles.help}>{children}</p>;
}

export interface GestureProps {
  /** Начало жеста — значение пойдёт в историю одним шагом после onGestureEnd */
  onGestureStart?: () => void;
  onGestureEnd?: () => void;
}

export interface RangeFieldProps extends GestureProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** Подпись текущего значения; по умолчанию — само число */
  format?: (value: number) => string;
  /** Подсказка при наведении; по умолчанию — что значение меняется сразу */
  title?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}

/** Ползунок: меняет значение сразу, во время движения. */
export function RangeField({
  label,
  value,
  min,
  max,
  step = 1,
  format,
  title = 'Ползунок: значение меняется сразу, во время движения',
  disabled = false,
  onChange,
  onGestureStart,
  onGestureEnd,
}: RangeFieldProps) {
  return (
    <label className={styles.field} title={title}>
      <span className={styles.fieldLabelRow}>
        <span className={styles.fieldLabel}>{label}</span>
        <span className={styles.fieldValue}>{format ? format(value) : value}</span>
      </span>
      <input
        type="range"
        className={styles.range}
        value={value}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        aria-label={label}
        onChange={(event) => onChange(Number(event.target.value))}
        onPointerDown={onGestureStart}
        onPointerUp={onGestureEnd}
        onPointerCancel={onGestureEnd}
        onKeyDown={onGestureStart}
        onKeyUp={onGestureEnd}
        onBlur={onGestureEnd}
      />
    </label>
  );
}

export function ToggleField({
  label,
  checked,
  title,
  disabled = false,
  onChange,
}: {
  label: ReactNode;
  checked: boolean;
  /** Подсказка при наведении на переключатель */
  title: string;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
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

export interface SelectFieldProps<T extends string> {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  /** Подсказка при наведении */
  title: string;
  disabled?: boolean;
  onChange: (value: T) => void;
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  title,
  disabled = false,
  onChange,
}: SelectFieldProps<T>) {
  return (
    <label className={styles.field} title={title}>
      <span className={styles.fieldLabel}>{label}</span>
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
    </label>
  );
}

export function ColorField({
  label,
  value,
  title,
  disabled = false,
  onChange,
}: {
  label: string;
  /** '#rrggbb' */
  value: string;
  /** Подсказка при наведении */
  title: string;
  disabled?: boolean;
  onChange: (color: string) => void;
}) {
  // код цвета правится текстом: пока поле в фокусе, в нём то, что печатает пользователь
  const [text, setText] = useState(value);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setText(value);
  }, [value, focused]);

  const commit = () => {
    const rgb = parseHexColor(text);
    if (text.trim() !== '' && rgb && rgbToHex(rgb) !== value) onChange(rgbToHex(rgb));
    else setText(value);
  };

  return (
    <label className={styles.field} title={title}>
      <span className={styles.fieldLabel}>{label}</span>
      <span className={styles.row}>
        <input
          type="color"
          className={styles.colorInput}
          value={value}
          disabled={disabled}
          aria-label={label}
          onChange={(event) => onChange(event.target.value)}
        />
        <input
          type="text"
          className={`${styles.input} ${styles.hexInput}`}
          value={text}
          spellCheck={false}
          disabled={disabled}
          aria-label={`${label} — HEX-код`}
          title="Код цвета: введите HEX-код (например, #d90652 или d90652) и нажмите Enter"
          onChange={(event) => setText(event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            commit();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit();
            if (event.key === 'Escape') setText(value);
          }}
        />
      </span>
    </label>
  );
}

export function TextAreaField({
  label,
  value,
  rows = 3,
  title,
  disabled = false,
  onChange,
  onBlur,
}: {
  label: string;
  value: string;
  rows?: number;
  /** Подсказка при наведении */
  title: string;
  disabled?: boolean;
  onChange: (value: string) => void;
  /** Поле потеряло фокус — набранный текст становится одним шагом истории */
  onBlur?: () => void;
}) {
  return (
    <label className={styles.field} title={title}>
      <span className={styles.fieldLabel}>{label}</span>
      <textarea
        className={styles.textarea}
        value={value}
        rows={rows}
        disabled={disabled}
        aria-label={label}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
      />
    </label>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <div className={styles.row}>{children}</div>;
}
