/**
 * Заглушки для тестов публичных форм (модалок сайта).
 *
 * Стили-модули в jest не транслируются: имена классов — из заглушки, по ним видно
 * состояние (например подсветку согласия). Кнопка — простая: её стили и glow-эффект
 * для тестов форм не нужны. Поле согласия — как настоящее: <label> с обязательным
 * чекбоксом и классом из аргумента.
 */
import React from 'react';

export function mockCssProxy() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

interface MockButtonProps {
  children?: React.ReactNode;
  type?: 'button' | 'submit' | 'reset';
  onClick?: () => void;
  disabled?: boolean;
  ariaDisabled?: boolean;
}

export function mockButton({ children, type, onClick, disabled, ariaDisabled }: MockButtonProps) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-disabled={ariaDisabled || undefined}
    >
      {children}
    </button>
  );
}

interface MockSiteConsentFieldProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
}

export function mockSiteConsentField({ checked, onChange, className }: MockSiteConsentFieldProps) {
  return (
    <label className={className}>
      <input
        type="checkbox"
        required
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      Я согласен(-на) на обработку персональных данных
    </label>
  );
}
