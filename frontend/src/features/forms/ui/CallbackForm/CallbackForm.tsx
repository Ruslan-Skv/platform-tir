'use client';

import React, { useCallback, useRef, useState } from 'react';

import { getNameError, getPhoneError, getRequiredError } from '../../lib/field-validation';
import { loadFormDraft } from '../../lib/form-draft';
import { usePublicForm } from '../../lib/usePublicForm';
import type { CallbackFormData } from '../../types/forms';
import {
  FormField,
  FormFooter,
  FormPerks,
  FormSelect,
  autoGrowTextareaRef,
  fitTextareaHeight,
} from '../shared';
import layout from '../shared/FormLayout/FormLayout.module.css';
import type { CallbackFormProps } from '../types';

/** Варианты времени звонка: строка уходит в заявку и в уведомления как есть */
const TIME_SLOTS = [
  'В любое время',
  'Утром (09:00-12:00)',
  'Днем (12:00-15:00)',
  'Вечером (15:00-18:00)',
  'После 18:00',
];
const TIME_PLACEHOLDER = 'Выберите время';

/** Ключ черновика формы в хранилище вкладки */
const DRAFT_KEY = 'callback';

/** Обязательные поля; после неудачной попытки отправить курсор встаёт в первое из них */
type RequiredField = 'name' | 'phone' | 'preferredTime';

const isFilled = (value: string | undefined) => (value ?? '').trim().length > 0;

/** Пустая форма или то, что посетитель успел ввести в прошлый раз */
const createInitialState = (): CallbackFormData => {
  const draft = loadFormDraft(DRAFT_KEY);
  const preferredTime = draft?.preferredTime ?? '';

  return {
    name: draft?.name ?? '',
    phone: draft?.phone ?? '',
    email: '',
    preferredTime: TIME_SLOTS.includes(preferredTime) ? preferredTime : '',
    comment: draft?.comment ?? '',
  };
};

export const CallbackForm: React.FC<CallbackFormProps> = ({ onSubmit, loading = false }) => {
  const [formData, setFormData] = useState<CallbackFormData>(createInitialState);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const timeButtonRef = useRef<HTMLButtonElement>(null);
  const consentBlockRef = useRef<HTMLDivElement>(null);

  const errors: Record<RequiredField, string | null> = {
    name: getNameError(formData.name),
    phone: getPhoneError(formData.phone),
    preferredTime: getRequiredError(formData.preferredTime, 'Выберите время звонка'),
  };

  const focusTarget = useCallback((target: RequiredField | 'consent'): HTMLElement | null => {
    if (target === 'name') return nameInputRef.current;
    if (target === 'phone') return phoneInputRef.current;
    if (target === 'preferredTime') return timeButtonRef.current;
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
        comment: formData.comment?.trim(),
      }),
    // Незаполненная заявка переживает закрытие модалки (согласие — нет)
    draft: {
      key: DRAFT_KEY,
      value: {
        name: formData.name,
        phone: formData.phone,
        preferredTime: formData.preferredTime,
        comment: formData.comment ?? '',
      },
    },
  });

  const handleChange = (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleCommentChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    handleChange(event);
    fitTextareaHeight(event.currentTarget);
  };

  return (
    <form onSubmit={form.handleSubmit} noValidate className={layout.form}>
      <FormPerks items={['Перезвоним в течение 15 минут в выбранное время']} />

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
        <FormSelect
          label="Время звонка"
          required
          className={`${layout.fieldThirdSolo} ${layout.listToLeft}`}
          placeholder={TIME_PLACEHOLDER}
          triggerRef={timeButtonRef}
          valid={isFilled(formData.preferredTime)}
          error={form.error('preferredTime')}
          value={formData.preferredTime}
          onChange={(value) => setFormData((prev) => ({ ...prev, preferredTime: value }))}
          options={[
            { value: '', label: TIME_PLACEHOLDER },
            ...TIME_SLOTS.map((slot) => ({ value: slot, label: slot })),
          ]}
        />
        <FormField
          label="Комментарий"
          hint="необязательно"
          className={layout.fieldFull}
          valid={isFilled(formData.comment)}
        >
          <textarea
            ref={autoGrowTextareaRef}
            name="comment"
            rows={1}
            value={formData.comment ?? ''}
            onChange={handleCommentChange}
            placeholder="Тема разговора…"
          />
        </FormField>
      </div>

      <FormFooter
        ready={form.ready}
        loading={loading}
        submitLabel="Заказать звонок"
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
