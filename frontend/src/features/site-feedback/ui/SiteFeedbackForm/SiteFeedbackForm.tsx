'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';

import { useUserAuth } from '@/features/auth/context/UserAuthContext';
import {
  getNameError,
  getOptionalEmailError,
  getOptionalPhoneError,
  getRequiredError,
} from '@/features/forms/lib/field-validation';
import { loadFormDraft } from '@/features/forms/lib/form-draft';
import { usePublicForm } from '@/features/forms/lib/usePublicForm';
import {
  ChoiceChips,
  FormField,
  FormFooter,
  FormPerks,
  autoGrowTextareaRef,
  fitTextareaHeight,
} from '@/features/forms/ui/shared';
import layout from '@/features/forms/ui/shared/FormLayout/FormLayout.module.css';
import type { SitePlatformFeedbackType } from '@/shared/api/site-feedback';

import type { SiteFeedbackData } from '../../context/SiteFeedbackContext';
import styles from './SiteFeedbackForm.module.css';

/** Типы сообщения: значение уходит на сервер как есть, подпись — только в интерфейсе */
const FEEDBACK_TYPES: ReadonlyArray<{ value: SitePlatformFeedbackType; label: string }> = [
  { value: 'SUGGESTION', label: 'Предложение по улучшению' },
  { value: 'BUG', label: 'Сообщение об ошибке' },
];

/** Подсказка в пустом поле сообщения — о чём рассказывать в выбранном типе */
const TEXT_PLACEHOLDERS: Record<SitePlatformFeedbackType, string> = {
  SUGGESTION: 'Что, по-вашему, стоит улучшить на сайте…',
  BUG: 'Что случилось и на какой странице…',
};

/** Тип по умолчанию — предложение */
const DEFAULT_TYPE: SitePlatformFeedbackType = 'SUGGESTION';

/** Потолок длины сообщения — как на сервере */
const TEXT_MAX_LENGTH = 4000;

/** Ключ черновика формы в хранилище вкладки */
const DRAFT_KEY = 'site-feedback';

/** Значения полей формы: у необязательных контактов пустая строка, пока они не заполнены */
export interface SiteFeedbackFormData {
  type: SitePlatformFeedbackType;
  senderName: string;
  senderEmail: string;
  senderPhone: string;
  text: string;
}

/** Обязательные и проверяемые поля; после неудачной попытки отправить курсор встаёт в первое с ошибкой */
type Field = 'senderName' | 'senderEmail' | 'senderPhone' | 'text';

export interface SiteFeedbackFormProps {
  /** Возвращает, принято ли сообщение: по успеху черновик очищается, по ошибке поля остаются заполненными */
  onSubmit: (data: SiteFeedbackData) => Promise<boolean>;
  loading?: boolean;
}

const isFeedbackType = (value: string | undefined): value is SitePlatformFeedbackType =>
  FEEDBACK_TYPES.some((option) => option.value === value);

const isFilled = (value: string) => value.trim().length > 0;

/** Пустая форма или то, что посетитель успел ввести в прошлый раз */
const createInitialState = (): SiteFeedbackFormData => {
  const draft = loadFormDraft(DRAFT_KEY);
  const type = draft?.type;

  return {
    type: isFeedbackType(type) ? type : DEFAULT_TYPE,
    senderName: draft?.senderName ?? '',
    senderEmail: draft?.senderEmail ?? '',
    senderPhone: draft?.senderPhone ?? '',
    text: draft?.text ?? '',
  };
};

export const SiteFeedbackForm: React.FC<SiteFeedbackFormProps> = ({
  onSubmit,
  loading = false,
}) => {
  const { user } = useUserAuth();
  const [formData, setFormData] = useState<SiteFeedbackFormData>(createInitialState);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const emailInputRef = useRef<HTMLInputElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const textInputRef = useRef<HTMLTextAreaElement>(null);
  const consentBlockRef = useRef<HTMLDivElement>(null);

  // Авторизованного посетителя не заставляем представляться заново
  useEffect(() => {
    if (!user) return;
    const senderName = `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim();
    setFormData((prev) => ({ ...prev, senderName, senderEmail: user.email ?? '' }));
  }, [user]);

  const errors: Record<Field, string | null> = {
    senderName: getNameError(formData.senderName),
    senderEmail: getOptionalEmailError(formData.senderEmail),
    senderPhone: getOptionalPhoneError(formData.senderPhone),
    text: getRequiredError(formData.text, 'Напишите сообщение'),
  };

  const focusTarget = useCallback((target: Field | 'consent'): HTMLElement | null => {
    if (target === 'senderName') return nameInputRef.current;
    if (target === 'senderEmail') return emailInputRef.current;
    if (target === 'senderPhone') return phoneInputRef.current;
    if (target === 'text') return textInputRef.current;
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
        type: formData.type,
        text: formData.text.trim(),
        senderName: formData.senderName.trim(),
        senderEmail: formData.senderEmail.trim() || undefined,
        senderPhone: formData.senderPhone.trim() || undefined,
      }),
    // Незаполненное сообщение переживает закрытие модалки (согласие — нет). Тип — только
    // когда выбран нестандартный: иначе нетронутая форма оставляла бы в хранилище черновик
    draft: {
      key: DRAFT_KEY,
      value: {
        type: formData.type === DEFAULT_TYPE ? '' : formData.type,
        senderName: formData.senderName,
        senderEmail: formData.senderEmail,
        senderPhone: formData.senderPhone,
        text: formData.text,
      },
    },
  });

  const handleChange = (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleTextChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    handleChange(event);
    fitTextareaHeight(event.currentTarget);
  };

  /** Сообщение, восстановленное из черновика, — сразу во всю свою высоту */
  const handleTextRef = useCallback((element: HTMLTextAreaElement | null) => {
    textInputRef.current = element;
    autoGrowTextareaRef(element);
  }, []);

  return (
    <form onSubmit={form.handleSubmit} noValidate className={layout.form}>
      <FormPerks
        items={[
          'Страница, с которой вы пишете, приложится к сообщению сама',
          'Контакты не обязательны — но ответить сумеем только по ним',
        ]}
      />

      <div className={layout.grid}>
        <FormField label="Тип сообщения" group className={layout.fieldFull}>
          <ChoiceChips
            name="site-feedback-type"
            label="Тип сообщения"
            className={styles.typeChips}
            value={formData.type}
            onChange={(value) =>
              setFormData((prev) => ({ ...prev, type: value as SitePlatformFeedbackType }))
            }
            options={FEEDBACK_TYPES.map((option) => ({
              value: option.value,
              content: option.label,
            }))}
          />
        </FormField>
        <FormField
          label="Имя"
          required
          className={layout.fieldThird}
          valid={form.valid('senderName')}
          error={form.error('senderName')}
        >
          <input
            ref={nameInputRef}
            type="text"
            name="senderName"
            required
            autoComplete="name"
            maxLength={200}
            value={formData.senderName}
            onChange={handleChange}
            placeholder="Как к вам обращаться?"
          />
        </FormField>
        <FormField
          label="Email"
          hint="необязательно"
          className={layout.fieldThird}
          valid={form.valid('senderEmail') && isFilled(formData.senderEmail)}
          error={form.error('senderEmail')}
        >
          <input
            ref={emailInputRef}
            type="email"
            name="senderEmail"
            inputMode="email"
            autoComplete="email"
            maxLength={200}
            value={formData.senderEmail}
            onChange={handleChange}
            placeholder="anna@example.com"
          />
        </FormField>
        <FormField
          label="Телефон"
          hint="необязательно"
          className={layout.fieldThirdSolo}
          valid={form.valid('senderPhone') && isFilled(formData.senderPhone)}
          error={form.error('senderPhone')}
        >
          <input
            ref={phoneInputRef}
            type="tel"
            name="senderPhone"
            inputMode="tel"
            autoComplete="tel"
            maxLength={50}
            value={formData.senderPhone}
            onChange={handleChange}
            placeholder="+7 (900) 123-45-67"
          />
        </FormField>
        <FormField
          label="Сообщение"
          required
          hint={`${formData.text.length} / ${TEXT_MAX_LENGTH}`}
          className={`${layout.fieldFull} ${styles.fieldText}`}
          valid={form.valid('text')}
          error={form.error('text')}
        >
          <textarea
            ref={handleTextRef}
            name="text"
            rows={1}
            required
            maxLength={TEXT_MAX_LENGTH}
            value={formData.text}
            onChange={handleTextChange}
            placeholder={TEXT_PLACEHOLDERS[formData.type]}
          />
        </FormField>
      </div>

      <FormFooter
        ready={form.ready}
        loading={loading}
        submitLabel="Отправить"
        consent={{
          checked: form.consent,
          attention: form.consentAttention,
          onChange: form.onConsentChange,
          hint: 'Подтвердите согласие на обработку данных — без него мы не сможем принять сообщение',
        }}
        consentRef={consentBlockRef}
      />
    </form>
  );
};
