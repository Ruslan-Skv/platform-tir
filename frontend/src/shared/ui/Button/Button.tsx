import React from 'react';

import styles from './Button.module.css';

export interface ButtonProps {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'secondary' | 'outline' | 'menu' | 'link';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  /**
   * Выглядит как disabled (приглушён, без hover-эффектов) и объявлен aria-disabled, но
   * остаётся кликабельным — чтобы форма могла объяснить, чего не хватает для отправки
   */
  ariaDisabled?: boolean;
  style?: React.CSSProperties;
  'data-action-button'?: string;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  onClick,
  variant = 'outline',
  size = 'md',
  className = '',
  type = 'button',
  disabled = false,
  ariaDisabled = false,
  style,
  'data-action-button': dataActionButton,
}) => {
  const variantClass = styles[variant] || '';
  const sizeClass = styles[size] || '';
  const disabledClass = disabled || ariaDisabled ? styles.disabled : '';

  return (
    <button
      type={type}
      onClick={ariaDisabled ? undefined : onClick}
      disabled={disabled}
      aria-disabled={ariaDisabled || undefined}
      className={`${styles.base} ${variantClass} ${sizeClass} ${disabledClass} ${className}`}
      style={style}
      data-action-button={dataActionButton}
    >
      <span className={styles.content}>{children}</span>
      <div className={styles.glow} />
    </button>
  );
};
