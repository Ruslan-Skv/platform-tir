'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';

import { getMeasurementFormOptions } from '@/shared/api/forms';
import { usePhoneLayout } from '@/shared/lib/hooks';

import { getNameError, getPhoneError, getRequiredError } from '../../lib/field-validation';
import { loadFormDraft } from '../../lib/form-draft';
import { usePublicForm } from '../../lib/usePublicForm';
import type { MeasurementFormData } from '../../types/forms';
import { ChoiceChips, FormField, FormFooter, FormPerks, FormSelect } from '../shared';
import layout from '../shared/FormLayout/FormLayout.module.css';
import styles from './MeasurementForm.module.css';
import { type MeasurementDate, getMeasurementDates } from './measurement-dates';

const DEFAULT_PRODUCT_TYPES = [
  'Межкомнатные двери',
  'Входные двери',
  'Окна',
  'Потолки',
  'Жалюзи',
  'Мебель',
  'Ремонт квартиры',
  'Ремонт помещения',
  'Не знаю, нужна консультация',
];

/** Дата замера, когда она не выбрана (на телефоне поля нет): на сервере дата обязательна,
 *  а менеджер всё равно созванивается и договаривается о визите */
const DATE_TO_BE_AGREED = 'По согласованию';

/** Ключ черновика формы в хранилище вкладки */
const DRAFT_KEY = 'measurement';

export interface MeasurementFormProps {
  onSubmit: (data: MeasurementFormData) => Promise<boolean>;
  loading?: boolean;
}

/** Обязательные поля; после неудачной попытки отправить курсор встаёт в первое из них */
type RequiredField = 'name' | 'phone' | 'address';

const isFilled = (value: string | undefined) => (value ?? '').trim().length > 0;

/** Пустая форма или то, что посетитель успел ввести в прошлый раз. Дату из черновика берём,
 * только пока она ещё в ряду: вкладка могла быть открыта несколько дней */
const createInitialState = (dates: MeasurementDate[]): MeasurementFormData => {
  const draft = loadFormDraft(DRAFT_KEY);
  const date = draft?.preferredDate ?? '';

  return {
    name: draft?.name ?? '',
    phone: draft?.phone ?? '',
    address: draft?.address ?? '',
    preferredDate: dates.some((item) => item.value === date) ? date : '',
    preferredTime: '',
    productType: draft?.productType ?? '',
    comments: draft?.comments ?? '',
  };
};

/** Комментарий — в одну строку и растёт вместе с текстом */
const fitCommentHeight = (element: HTMLTextAreaElement) => {
  element.style.height = '';
  element.style.height = `${element.scrollHeight}px`;
};

export const MeasurementForm: React.FC<MeasurementFormProps> = ({ onSubmit, loading = false }) => {
  // Даты считаются один раз — при открытии формы; по ним же сверяем дату из черновика
  const [dates] = useState(() => getMeasurementDates());
  const [formData, setFormData] = useState<MeasurementFormData>(() => createInitialState(dates));
  const [productTypes, setProductTypes] = useState<string[]>([]);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const addressInputRef = useRef<HTMLInputElement>(null);
  const consentBlockRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    getMeasurementFormOptions()
      .then(({ options }) => {
        if (!cancelled) setProductTypes(options);
      })
      .catch(() => {
        if (!cancelled) setProductTypes([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Телефон — короткая форма: без даты замера
  const isPhone = usePhoneLayout();

  const errors: Record<RequiredField, string | null> = {
    name: getNameError(formData.name),
    phone: getPhoneError(formData.phone),
    address: getRequiredError(formData.address, 'Укажите адрес объекта'),
  };

  const focusTarget = useCallback((target: RequiredField | 'consent'): HTMLElement | null => {
    if (target === 'name') return nameInputRef.current;
    if (target === 'phone') return phoneInputRef.current;
    if (target === 'address') return addressInputRef.current;
    return (
      consentBlockRef.current?.querySelector<HTMLInputElement>('input[type="checkbox"]') ?? null
    );
  }, []);

  const form = usePublicForm({
    errors,
    focusTarget,
    loading,
    onSubmit: () =>
      onSubmit({
        ...formData,
        address: formData.address.trim(),
        preferredDate: formData.preferredDate || DATE_TO_BE_AGREED,
      }),
    // Незаполненная заявка переживает закрытие модалки (согласие — нет)
    draft: {
      key: DRAFT_KEY,
      value: {
        name: formData.name,
        phone: formData.phone,
        address: formData.address,
        preferredDate: formData.preferredDate,
        productType: formData.productType ?? '',
        comments: formData.comments ?? '',
      },
    },
  });

  const setFieldValue = (name: string, value: string) => {
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleChange = (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setFieldValue(event.target.name, event.target.value);
  };

  const handleCommentChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    handleChange(event);
    fitCommentHeight(event.currentTarget);
  };

  /** Восстановленный из черновика комментарий — сразу во всю свою высоту */
  const handleCommentRef = (element: HTMLTextAreaElement | null) => {
    if (element) fitCommentHeight(element);
  };

  const displayProductTypes = productTypes.length > 0 ? productTypes : DEFAULT_PRODUCT_TYPES;

  return (
    // noValidate: браузерное сообщение об ошибке не стилизовать, свои подсказки — ниже
    <form onSubmit={form.handleSubmit} noValidate className={layout.form}>
      <FormPerks items={['Бесплатный выезд и замер', 'Расчёт стоимости']} />

      <div className={layout.grid}>
        <FormField
          label="Имя"
          required
          className={layout.fieldThird}
          valid={form.valid('name')}
          error={form.error('name')}
        >
          <input
            ref={nameInputRef}
            type="text"
            name="name"
            required
            autoComplete="name"
            value={formData.name}
            onChange={handleChange}
            placeholder="Ваше имя"
          />
        </FormField>
        <FormField
          label="Телефон"
          required
          className={layout.fieldThird}
          valid={form.valid('phone')}
          error={form.error('phone')}
        >
          <input
            ref={phoneInputRef}
            type="tel"
            name="phone"
            required
            inputMode="tel"
            autoComplete="tel"
            value={formData.phone}
            onChange={handleChange}
            placeholder="+7 (900) 123-45-67"
          />
        </FormField>
        <FormField
          label="Адрес"
          required
          className={layout.fieldThirdSolo}
          valid={form.valid('address')}
          error={form.error('address')}
        >
          <input
            ref={addressInputRef}
            type="text"
            name="address"
            required
            autoComplete="street-address"
            value={formData.address}
            onChange={handleChange}
            placeholder="Город, улица, дом"
          />
        </FormField>
        <FormSelect
          label="Интересующий товар"
          className={layout.fieldHalf}
          placeholder="Не выбрано"
          valid={isFilled(formData.productType)}
          value={formData.productType ?? ''}
          onChange={(value) => setFieldValue('productType', value)}
          options={[
            { value: '', label: 'Не выбрано' },
            ...displayProductTypes.map((type) => ({ value: type, label: type })),
          ]}
        />
        <FormField
          label="Комментарий"
          hint="необязательно"
          className={layout.fieldHalf}
          valid={isFilled(formData.comments)}
        >
          <textarea
            ref={handleCommentRef}
            name="comments"
            rows={1}
            value={formData.comments}
            onChange={handleCommentChange}
            placeholder="Дополнительная информация…"
          />
        </FormField>
        {!isPhone && (
          <FormField label="Желаемая дата замера" group className={layout.fieldFull}>
            <ChoiceChips
              name="preferredDate"
              label="Желаемая дата замера"
              clearable
              value={formData.preferredDate}
              onChange={(value) => setFieldValue('preferredDate', value)}
              options={dates.map((date) => ({
                value: date.value,
                ariaLabel: date.longLabel,
                content: (
                  <>
                    <span className={styles.dateWeekday}>{date.weekday}</span>
                    <span className={styles.dateDay}>
                      {date.day}
                      {date.showMonth && <span className={styles.dateMonth}>{date.month}</span>}
                    </span>
                  </>
                ),
              }))}
            />
          </FormField>
        )}
      </div>

      <FormFooter
        ready={form.ready}
        loading={loading}
        submitLabel="Записаться на замер"
        consent={{
          checked: form.consent,
          attention: form.consentAttention,
          onChange: form.onConsentChange,
        }}
        consentRef={consentBlockRef}
      />
    </form>
  );
};
