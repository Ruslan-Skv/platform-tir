'use client';

import React from 'react';

import type { SellerLegalEntityType } from '@/shared/lib/legal/seller-legal';

import styles from './SellerLegalSettingsPage.module.css';

export type SellerLegalFormState = {
  pageTitle: string;
  legalName: string;
  entityType: SellerLegalEntityType;
  inn: string;
  ogrn: string;
  legalAddress: string;
  phone: string;
  email: string;
  isPublished: boolean;
};

type SellerLegalFormFieldsProps = {
  form: SellerLegalFormState;
  onChange: <K extends keyof SellerLegalFormState>(key: K, value: SellerLegalFormState[K]) => void;
};

/** Поля продавца — общие для страницы «Информация о продавце» и мастера первого входа. */
export function SellerLegalFormFields({ form, onChange }: SellerLegalFormFieldsProps) {
  return (
    <>
      <label className={styles.field}>
        <span>Полное наименование продавца</span>
        <input
          type="text"
          value={form.legalName}
          onChange={(e) => onChange('legalName', e.target.value)}
          placeholder="Индивидуальный предприниматель ..."
          required
        />
      </label>

      <label className={styles.field}>
        <span>Тип продавца</span>
        <select
          value={form.entityType}
          onChange={(e) => onChange('entityType', e.target.value as SellerLegalEntityType)}
        >
          <option value="IP">Индивидуальный предприниматель (ОГРНИП)</option>
          <option value="UL">Юридическое лицо (ОГРН)</option>
        </select>
      </label>

      <label className={styles.field}>
        <span>ИНН</span>
        <input
          type="text"
          value={form.inn}
          onChange={(e) => onChange('inn', e.target.value)}
          placeholder="Необязательно, но рекомендуется"
        />
      </label>

      <label className={styles.field}>
        <span>{form.entityType === 'UL' ? 'ОГРН' : 'ОГРНИП'}</span>
        <input
          type="text"
          value={form.ogrn}
          onChange={(e) => onChange('ogrn', e.target.value)}
          required
        />
      </label>

      <label className={styles.field}>
        <span>Юридический адрес</span>
        <textarea
          value={form.legalAddress}
          onChange={(e) => onChange('legalAddress', e.target.value)}
          rows={3}
          required
        />
      </label>

      <label className={styles.field}>
        <span>Контактный телефон</span>
        <input
          type="text"
          value={form.phone}
          onChange={(e) => onChange('phone', e.target.value)}
          required
        />
      </label>

      <label className={styles.field}>
        <span>E-mail</span>
        <input
          type="email"
          value={form.email}
          onChange={(e) => onChange('email', e.target.value)}
          required
        />
      </label>
    </>
  );
}
