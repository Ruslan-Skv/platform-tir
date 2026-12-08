'use client';

import { type ReactNode, useEffect, useState } from 'react';

import { parseHexColor, rgbToHex } from '@/features/photo-template/lib/color-utils';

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
  /** false — текст в одну строку: Enter не переносит строку, а завершает правку */
  multiline?: boolean;
  /** Подсказка при наведении на всё поле */
  title?: string;
}

export function TextAreaField({
  label,
  value,
  onChange,
  rows = 3,
  placeholder,
  multiline = true,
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
        // без переноса строк браузер всё равно вставил бы разрыв строки — его пришлось бы стирать руками
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !multiline) {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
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
  /** Единица измерения — подпись после точного значения, например «%» */
  unit?: string;
  /**
   * Как значение ползунка превращается в число точного ввода и обратно — когда единицы разные
   * (толщина линий хранится как 1, а показывается «100%»)
   */
  toInputValue?: (value: number) => number;
  fromInputValue?: (input: number) => number;
  onChange: (value: number) => void;
  disabled?: boolean;
  /** Своё описание; по умолчанию — что значение меняется сразу */
  title?: string;
}

const sameValue = (value: number): number => value;

/** Число без лишних нулей после запятой: 63 → «63», 1.25 → «1.25». */
function formatNumber(value: number): string {
  return String(Number(value.toFixed(6)));
}

/**
 * Ползунок: меняет значение сразу, во время движения. Рядом — поле точного значения:
 * ползунком в заданную величину попасть трудно, числом она задаётся точно.
 */
export function RangeField({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  toInputValue = sameValue,
  fromInputValue = sameValue,
  onChange,
  disabled = false,
  title = 'Ползунок: значение меняется сразу, во время движения',
}: RangeFieldProps) {
  // точное значение правится числом: пока поле в фокусе, в нём то, что печатает пользователь
  const shown = toInputValue(value);
  const [text, setText] = useState(formatNumber(shown));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setText(formatNumber(shown));
  }, [shown, focused]);

  const commit = () => {
    const typed = Number(text.replace(',', '.'));
    const valid = text.trim() !== '' && Number.isFinite(typed);
    // как на ползунке: значение прилипает к шагу и не выходит за пределы
    const snapped = min + Math.round((fromInputValue(typed) - min) / step) * step;
    const next = valid ? Math.min(max, Math.max(min, Number(snapped.toFixed(6)))) : value;
    if (next !== value) onChange(next);
    setText(formatNumber(toInputValue(next)));
  };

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
        <input
          type="number"
          className={`${styles.input} ${styles.rangeInput}`}
          value={text}
          min={toInputValue(min)}
          max={toInputValue(max)}
          step={toInputValue(step)}
          inputMode="decimal"
          disabled={disabled}
          aria-label={typeof label === 'string' ? `${label} — точное значение` : undefined}
          title="Точное значение: введите число и нажмите Enter"
          onChange={(event) => setText(event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            commit();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit();
            if (event.key === 'Escape') setText(formatNumber(shown));
          }}
        />
        {unit !== '' && <span className={styles.rangeUnit}>{unit}</span>}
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
        <input
          type="text"
          className={`${styles.input} ${styles.hexInput}`}
          value={text}
          spellCheck={false}
          disabled={disabled}
          aria-label={typeof label === 'string' ? `${label} — HEX-код` : undefined}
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
