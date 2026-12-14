'use client';

import React, { useCallback, useRef, useState } from 'react';

import { getEmailError, getNameError, getRequiredError } from '../../lib/field-validation';
import { loadFormDraft } from '../../lib/form-draft';
import { usePublicForm } from '../../lib/usePublicForm';
import type { DirectorMessageFormData } from '../../types/forms';
import {
  FormField,
  FormFooter,
  FormPerks,
  FormSelect,
  autoGrowTextareaRef,
  fitTextareaHeight,
} from '../shared';
import layout from '../shared/FormLayout/FormLayout.module.css';
import styles from './DirectorMessageForm.module.css';

/** Темы письма: значение — ключ, под ним письмо хранится и уходит директору */
const SUBJECTS = [
  { value: 'complaint', label: 'Жалоба' },
  { value: 'suggestion', label: 'Предложение' },
  { value: 'cooperation', label: 'Сотрудничество' },
  { value: 'question', label: 'Вопрос' },
  { value: 'other', label: 'Другое' },
];
const SUBJECT_PLACEHOLDER = 'Выберите тему';

/** Ключ черновика формы в хранилище вкладки */
const DRAFT_KEY = 'director-message';

export interface DirectorMessageFormProps {
  /** Возвращает, принято ли письмо: по успеху черновик очищается, по ошибке поля остаются заполненными */
  onSubmit: (data: DirectorMessageFormData) => Promise<boolean>;
  loading?: boolean;
}

/** Обязательные поля; после неудачной попытки отправить курсор встаёт в первое из них */
type RequiredField = 'name' | 'email' | 'subject' | 'message';

const isFilled = (value: string | undefined) => (value ?? '').trim().length > 0;

/** Пустая форма или то, что посетитель успел ввести в прошлый раз */
const createInitialState = (): DirectorMessageFormData => {
  const draft = loadFormDraft(DRAFT_KEY);
  const subject = draft?.subject ?? '';

  return {
    name: draft?.name ?? '',
    email: draft?.email ?? '',
    phone: draft?.phone ?? '',
    subject: SUBJECTS.some((item) => item.value === subject) ? subject : '',
    message: draft?.message ?? '',
  };
};

export const DirectorMessageForm: React.FC<DirectorMessageFormProps> = ({
  onSubmit,
  loading = false,
}) => {
  const [formData, setFormData] = useState<DirectorMessageFormData>(createInitialState);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const emailInputRef = useRef<HTMLInputElement>(null);
  const subjectButtonRef = useRef<HTMLButtonElement>(null);
  const messageInputRef = useRef<HTMLTextAreaElement>(null);
  const consentBlockRef = useRef<HTMLDivElement>(null);

  const errors: Record<RequiredField, string | null> = {
    name: getNameError(formData.name),
    email: getEmailError(formData.email),
    subject: getRequiredError(formData.subject, 'Выберите тему'),
    message: getRequiredError(formData.message, 'Напишите сообщение'),
  };

  const focusTarget = useCallback((target: RequiredField | 'consent'): HTMLElement | null => {
    if (target === 'name') return nameInputRef.current;
    if (target === 'email') return emailInputRef.current;
    if (target === 'subject') return subjectButtonRef.current;
    if (target === 'message') return messageInputRef.current;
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
        phone: formData.phone.trim(),
        message: formData.message.trim(),
      }),
    // Незаполненное письмо переживает закрытие модалки (согласие — нет)
    draft: {
      key: DRAFT_KEY,
      value: {
        name: formData.name,
        email: formData.email,
        phone: formData.phone,
        subject: formData.subject,
        message: formData.message,
      },
    },
  });

  const handleChange = (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleMessageChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    handleChange(event);
    fitTextareaHeight(event.currentTarget);
  };

  /** Сообщение, восстановленное из черновика, — сразу во всю свою высоту */
  const handleMessageRef = useCallback((element: HTMLTextAreaElement | null) => {
    messageInputRef.current = element;
    autoGrowTextareaRef(element);
  }, []);

  return (
    <form onSubmit={form.handleSubmit} noValidate className={layout.form}>
      <FormPerks items={['Конфиденциально', 'Ответ — в течение 24 часов']} />

      <div className={layout.grid}>
        <FormField
          label="Ваше имя"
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
            placeholder="Имя и фамилия"
          />
        </FormField>
        <FormField
          label="Email"
          required
          className={layout.fieldThird}
          valid={form.valid('email')}
          error={form.error('email')}
        >
          <input
            ref={emailInputRef}
            type="email"
            name="email"
            required
            inputMode="email"
            autoComplete="email"
            value={formData.email}
            onChange={handleChange}
            placeholder="anna@example.com"
          />
        </FormField>
        <FormField
          label="Телефон"
          hint="необязательно"
          className={layout.fieldThirdSolo}
          valid={isFilled(formData.phone)}
        >
          <input
            type="tel"
            name="phone"
            inputMode="tel"
            autoComplete="tel"
            value={formData.phone}
            onChange={handleChange}
            placeholder="+7 (900) 123-45-67"
          />
        </FormField>
        <FormSelect
          label="Тема"
          required
          className={layout.fieldHalf}
          placeholder={SUBJECT_PLACEHOLDER}
          triggerRef={subjectButtonRef}
          valid={isFilled(formData.subject)}
          error={form.error('subject')}
          value={formData.subject}
          onChange={(value) => setFormData((prev) => ({ ...prev, subject: value }))}
          options={[
            { value: '', label: SUBJECT_PLACEHOLDER },
            ...SUBJECTS.map((subject) => ({ value: subject.value, label: subject.label })),
          ]}
        />
        <FormField
          label="Сообщение"
          required
          className={`${layout.fieldHalf} ${styles.fieldMessage}`}
          valid={form.valid('message')}
          error={form.error('message')}
        >
          <textarea
            ref={handleMessageRef}
            name="message"
            rows={4}
            required
            value={formData.message}
            onChange={handleMessageChange}
            placeholder="Опишите вашу ситуацию, вопрос или предложение…"
          />
        </FormField>
      </div>

      <FormFooter
        ready={form.ready}
        loading={loading}
        submitLabel="Отправить письмо"
        consent={{
          checked: form.consent,
          attention: form.consentAttention,
          onChange: form.onConsentChange,
          hint: 'Подтвердите согласие на обработку данных — без него мы не сможем отправить письмо',
        }}
        consentRef={consentBlockRef}
      />
    </form>
  );
};
