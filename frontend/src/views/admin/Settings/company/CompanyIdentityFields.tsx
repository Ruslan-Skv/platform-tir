'use client';

import React from 'react';

import { COMPANY_PROFILE_MAX_LENGTH } from '@/shared/types/company-profile';

import styles from './CompanySettingsPage.module.css';
import { COMPANY_LABELS } from './labels';

export type CompanyTextFieldKey =
  | 'name'
  | 'shortName'
  | 'city'
  | 'phone'
  | 'email'
  | 'domain'
  | 'yandexMetrikaCounterId';

/** Все текстовые поля обязательны для формы; в domain — введённый домен, без подстановки из SITE_URL. */
/** Значения полей формы: всё строки (null профиля в форме — пустая строка). */
export type CompanyTextForm = Record<CompanyTextFieldKey, string>;

export const COMPANY_TEXT_FIELDS: {
  key: CompanyTextFieldKey;
  label: string;
  hint?: string;
  type?: string;
  required?: boolean;
  inputMode?: 'numeric' | 'tel' | 'url' | 'email' | 'search';
  pattern?: string;
}[] = [
  {
    key: 'name',
    label: COMPANY_LABELS.fields.name,
    hint: COMPANY_LABELS.fields.nameHint,
    required: true,
  },
  {
    key: 'shortName',
    label: COMPANY_LABELS.fields.shortName,
    hint: COMPANY_LABELS.fields.shortNameHint,
  },
  { key: 'city', label: COMPANY_LABELS.fields.city, hint: COMPANY_LABELS.fields.cityHint },
  { key: 'phone', label: COMPANY_LABELS.fields.phone },
  { key: 'email', label: COMPANY_LABELS.fields.email, type: 'email' },
  { key: 'domain', label: COMPANY_LABELS.fields.domain },
  {
    key: 'yandexMetrikaCounterId',
    label: COMPANY_LABELS.fields.yandexMetrikaCounterId,
    hint: COMPANY_LABELS.fields.yandexMetrikaCounterIdHint,
    inputMode: 'numeric',
    pattern: '[0-9]*',
  },
];

type CompanyIdentityFieldsProps = {
  form: CompanyTextForm;
  /** Домен из сохранённого профиля — для подсказки, пока поле пустое */
  savedDomain?: string;
  onChange: (key: CompanyTextFieldKey, value: string) => void;
  /** Префикс id полей */
  idPrefix?: string;
  /** Обязателен ли город: в мастере первого входа без него не начать работу */
  requireCity?: boolean;
};

/** Поля «Название и контакты» профиля компании — общие для страницы настроек и мастера первого входа. */
export function CompanyIdentityFields({
  form,
  savedDomain,
  onChange,
  idPrefix = 'company-profile',
  requireCity = false,
}: CompanyIdentityFieldsProps) {
  return (
    <>
      {COMPANY_TEXT_FIELDS.map((field) => {
        const id = `${idPrefix}-${field.key}`;
        return (
          <div key={field.key} className={styles.field}>
            <label htmlFor={id}>{field.label}</label>
            <input
              id={id}
              type={field.type ?? 'text'}
              value={form[field.key]}
              onChange={(e) => onChange(field.key, e.target.value)}
              maxLength={COMPANY_PROFILE_MAX_LENGTH[field.key]}
              inputMode={field.inputMode}
              pattern={field.pattern}
              required={field.required || (requireCity && field.key === 'city')}
              aria-describedby={`${id}-hint`}
            />
            {/* Подсказка вне label: имя поля для скринридеров и тестов — только название */}
            <span id={`${id}-hint`} className={styles.fieldHint}>
              {field.key === 'domain' && !form.domain.trim() && savedDomain
                ? `${COMPANY_LABELS.fields.domainHintEmpty} Сейчас: ${savedDomain}`
                : field.hint}
            </span>
          </div>
        );
      })}
    </>
  );
}
