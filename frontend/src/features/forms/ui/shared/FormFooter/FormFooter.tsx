'use client';

import { ArrowRightIcon } from '@heroicons/react/24/outline';

import React from 'react';

import { SiteConsentField } from '@/features/site-consent';
import { Button } from '@/shared/ui/Button';

import styles from './FormFooter.module.css';

const DEFAULT_CONSENT_HINT =
  'Подтвердите согласие на обработку данных — без него мы не сможем принять заявку';

export interface FormFooterProps {
  /** true — можно отправлять; иначе кнопка приглушена, но клик по ней показывает подсказки */
  ready: boolean;
  loading?: boolean;
  submitLabel: React.ReactNode;
  /** Кнопка слева от главной — шаг назад в многошаговой форме; не отправляет форму */
  before?: { label: React.ReactNode; onClick: () => void };
  /** Согласие на обработку данных; нет объекта — строки согласия в форме нет */
  consent?: {
    checked: boolean;
    /** Попытка отправить без согласия: строка подсвечена, под ней — пояснение */
    attention: boolean;
    onChange: (checked: boolean) => void;
    /** Пояснение вместо стандартного (…«принять заявку») */
    hint?: React.ReactNode;
  };
  /** Блок согласия — чтобы форма могла поставить курсор в чекбокс */
  consentRef?: React.Ref<HTMLDivElement>;
}

/**
 * Низ публичной формы: согласие на обработку данных и главная кнопка. Ставится внутри <form>:
 * кнопка отправляет форму, а показывает подсказки о незаполненном сама форма.
 */
export const FormFooter: React.FC<FormFooterProps> = ({
  ready,
  loading = false,
  submitLabel,
  before,
  consent,
  consentRef,
}) => (
  <div className={styles.footer}>
    {consent && (
      <div ref={consentRef}>
        <SiteConsentField
          checked={consent.checked}
          onChange={consent.onChange}
          className={
            consent.attention ? `${styles.consent} ${styles.consentAttention}` : styles.consent
          }
        />
        {consent.attention && (
          <span className={styles.consentHint} role="alert">
            {consent.hint ?? DEFAULT_CONSENT_HINT}
          </span>
        )}
      </div>
    )}

    <div className={styles.actions}>
      {/* Пока форма не готова, кнопка выглядит неактивной, но клик по ней показывает подсказки */}
      {before && (
        <Button
          type="button"
          variant="outline"
          className={`${styles.actionButton} ${styles.backButton}`}
          onClick={before.onClick}
          disabled={loading}
        >
          {before.label}
        </Button>
      )}
      <Button
        type="submit"
        variant="primary"
        className={`${styles.actionButton} ${styles.submitButton}`}
        disabled={loading}
        ariaDisabled={!ready}
        aria-busy={loading}
      >
        {loading ? (
          <>
            <span className={styles.spinner} aria-hidden="true" />
            Отправляем…
          </>
        ) : (
          <span className={styles.submitInner}>
            {submitLabel}
            <ArrowRightIcon className={styles.submitArrow} />
          </span>
        )}
      </Button>
    </div>
  </div>
);
