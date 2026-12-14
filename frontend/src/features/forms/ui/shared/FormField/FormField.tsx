import React, { useId } from 'react';

import styles from './FormField.module.css';

export interface FormFieldProps {
  label: string;
  /** Обязательное поле: звёздочка у подписи (атрибут required — у самого контрола) */
  required?: boolean;
  /** Бледная пометка справа от подписи (например «необязательно») */
  hint?: React.ReactNode;
  /** Заполнено верно — зелёная рамка (пустое необязательное поле — не ошибка и не «готово») */
  valid?: boolean;
  /** Ошибка заполнения: красная рамка и пояснение под полем; контрол получает aria-invalid */
  error?: React.ReactNode;
  /** Доп. класс: положение поля в сетке формы */
  className?: string;
  /**
   * Внутри несколько контролов (например группа радиокнопок): подпись — обычный текст,
   * иначе клик по подписи выбирал бы первый контрол
   */
  group?: boolean;
  children: React.ReactNode;
}

/** Поле формы публичного сайта: подпись и контрол в одном «стеклянном» блоке. */
export const FormField: React.FC<FormFieldProps> = ({
  label,
  required = false,
  hint,
  valid = false,
  error,
  className,
  group = false,
  children,
}) => {
  const id = useId();
  const controlId = `${id}-control`;
  const errorId = `${id}-error`;

  const classes = `${styles.field}${className ? ` ${className}` : ''}`;
  const labelText = (
    <>
      {label}
      {required && (
        <span className={styles.required} aria-hidden="true">
          {' '}
          *
        </span>
      )}
    </>
  );

  if (group) {
    return (
      <div className={classes} data-valid={valid || undefined}>
        <div className={styles.caption}>
          <span className={styles.label}>{labelText}</span>
          {hint && <span className={styles.hint}>{hint}</span>}
        </div>
        {children}
      </div>
    );
  }

  // Пояснение ошибки — доступное описание контрола (aria-describedby), а не часть его имени
  const control = React.isValidElement<React.HTMLAttributes<HTMLElement>>(children)
    ? React.cloneElement(
        children,
        error
          ? { id: controlId, 'aria-invalid': true, 'aria-describedby': errorId }
          : { id: controlId }
      )
    : children;

  /** Клик по «стеклу» блока (его отступам) — как клик по подписи: фокус в поле */
  const handleFieldClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    event.currentTarget.querySelector<HTMLElement>('input, textarea')?.focus();
  };

  return (
    <div
      className={classes}
      data-valid={valid || undefined}
      data-invalid={error ? true : undefined}
      onClick={handleFieldClick}
    >
      <div className={styles.caption}>
        <label className={styles.label} htmlFor={controlId}>
          {labelText}
        </label>
        {hint && <span className={styles.hint}>{hint}</span>}
      </div>
      {control}
      {error && (
        <span className={styles.error} id={errorId}>
          {error}
        </span>
      )}
    </div>
  );
};
