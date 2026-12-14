'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';

import { getQuoteFormOptions } from '@/shared/api/forms';

import { getNameError, getPhoneError } from '../../lib/field-validation';
import { loadFormDraft } from '../../lib/form-draft';
import { usePublicForm } from '../../lib/usePublicForm';
import type { QuoteFormData } from '../../types/forms';
import {
  FormField,
  FormFooter,
  FormPerks,
  autoGrowTextareaRef,
  fitTextareaHeight,
} from '../shared';
import layout from '../shared/FormLayout/FormLayout.module.css';
import type { QuoteFormProps } from '../types';
import styles from './QuoteForm.module.css';

const DEFAULT_OPTIONS = [
  'Межкомнатные двери',
  'Входные двери',
  'Окна',
  'Потолки',
  'Жалюзи',
  'Мебель',
  'Ремонт квартир',
];

const CUSTOM_OPTION_LABEL = 'Свой вариант';

/** Ключ черновика формы в хранилище вкладки */
const DRAFT_KEY = 'quote';

type Contacts = Omit<QuoteFormData, 'selectedOptions' | 'customOption'>;

interface InitialState {
  step: 1 | 2;
  selectedOptions: string[];
  customOption: string;
  contacts: Contacts;
}

/** Выбранные позиции хранятся в черновике строкой JSON */
const readSelectedOptions = (raw: string | undefined): string[] => {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
};

/**
 * Пустая форма или то, что посетитель успел ввести в прошлый раз. Если он уже перешёл
 * к контактам — открываем сразу второй шаг. Выбранные позиции сверяем со списком
 * (когда он известен сразу): позиции из черновика, которых уже нет, не подставляем.
 */
const createInitialState = (knownOptions?: string[]): InitialState => {
  const draft = loadFormDraft(DRAFT_KEY);
  const contacts: Contacts = {
    name: draft?.name ?? '',
    phone: draft?.phone ?? '',
    email: '',
    address: draft?.address ?? '',
    comment: draft?.comment ?? '',
  };
  const selectedOptions = readSelectedOptions(draft?.selectedOptions);

  return {
    step: Object.values(contacts).some((value) => value.trim() !== '') ? 2 : 1,
    selectedOptions: knownOptions
      ? selectedOptions.filter((option) => knownOptions.includes(option))
      : selectedOptions,
    customOption: draft?.customOption ?? '',
    contacts,
  };
};

const isFilled = (value: string | undefined) => (value ?? '').trim().length > 0;

export const QuoteForm: React.FC<QuoteFormProps> = ({
  options: optionsProp,
  onSubmit,
  loading = false,
}) => {
  const [initial] = useState(() => createInitialState(optionsProp));
  const [step, setStep] = useState<1 | 2>(initial.step);
  const [options, setOptions] = useState<string[]>(optionsProp ?? []);
  const [optionsLoading, setOptionsLoading] = useState(!optionsProp);
  const [selectedOptions, setSelectedOptions] = useState<string[]>(initial.selectedOptions);
  const [customOption, setCustomOption] = useState(initial.customOption);
  const [contacts, setContacts] = useState<Contacts>(initial.contacts);
  /** Без выбранной позиции дальше не идём; подсказку показываем после попытки */
  const [selectionAttempted, setSelectionAttempted] = useState(false);

  const firstOptionRef = useRef<HTMLInputElement>(null);
  const customOptionRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const consentBlockRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (optionsProp !== undefined) return;
    let cancelled = false;
    getQuoteFormOptions()
      .then(({ options: loaded }) => {
        if (cancelled) return;
        setOptions(loaded);
        // Позиции из черновика, которых уже нет в списке, не выбираем
        setSelectedOptions((prev) => prev.filter((option) => loaded.includes(option)));
      })
      .catch(() => {
        if (!cancelled) setOptions([]);
      })
      .finally(() => {
        if (!cancelled) setOptionsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [optionsProp]);

  const displayOptions = options.length > 0 ? options : DEFAULT_OPTIONS;
  const customFilled = customOption.trim().length > 0;
  const hasSelection = selectedOptions.length > 0 || customFilled;
  /** Выбранное могло исчезнуть (например, позиции убрали из списка, пока висела вкладка) — тогда шаг второй не про что */
  const currentStep: 1 | 2 = step === 2 && hasSelection ? 2 : 1;
  const summaryItems = [
    ...selectedOptions,
    ...(customFilled ? [`${CUSTOM_OPTION_LABEL}: ${customOption.trim()}`] : []),
  ];

  const errors: Record<'name' | 'phone', string | null> = {
    name: getNameError(contacts.name),
    phone: getPhoneError(contacts.phone),
  };

  const focusTarget = useCallback((target: 'name' | 'phone' | 'consent'): HTMLElement | null => {
    if (target === 'name') return nameInputRef.current;
    if (target === 'phone') return phoneInputRef.current;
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
        selectedOptions,
        customOption: customFilled ? customOption.trim() : undefined,
        ...contacts,
        address: contacts.address.trim(),
        comment: contacts.comment.trim(),
      }),
    // Незаполненная заявка переживает закрытие модалки — вместе с выбором первого шага (согласие — нет).
    // Выбор — строкой JSON; пустой выбор — как пустое поле, иначе нетронутая форма оставляла бы черновик
    draft: {
      key: DRAFT_KEY,
      value: {
        name: contacts.name,
        phone: contacts.phone,
        address: contacts.address,
        comment: contacts.comment,
        customOption,
        selectedOptions: selectedOptions.length > 0 ? JSON.stringify(selectedOptions) : '',
      },
    },
  });

  const toggleOption = (option: string) => {
    setSelectionAttempted(false);
    setSelectedOptions((prev) =>
      prev.includes(option) ? prev.filter((item) => item !== option) : [...prev, option]
    );
  };

  const handleCustomOptionChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setSelectionAttempted(false);
    setCustomOption(event.target.value);
  };

  const handleProceed = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;
    if (!hasSelection) {
      setSelectionAttempted(true);
      (firstOptionRef.current ?? customOptionRef.current)?.focus();
      return;
    }
    setStep(2);
  };

  const handleContactChange = (
    event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = event.target;
    setContacts((prev) => ({ ...prev, [name]: value }));
  };

  const handleCommentChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    handleContactChange(event);
    fitTextareaHeight(event.currentTarget);
  };

  if (currentStep === 1) {
    return (
      <form onSubmit={handleProceed} noValidate className={layout.form}>
        <div className={styles.stepTitle}>
          Выберите интересующие вас позиции — один или несколько вариантов
        </div>

        {optionsLoading ? (
          <div className={styles.loadingHint}>Загрузка вариантов…</div>
        ) : (
          <div className={styles.options} role="group" aria-label="Интересующие позиции">
            {displayOptions.map((option, index) => {
              const checked = selectedOptions.includes(option);
              return (
                <label key={option} className={styles.tile} data-active={checked || undefined}>
                  <input
                    ref={index === 0 ? firstOptionRef : undefined}
                    type="checkbox"
                    className={styles.input}
                    checked={checked}
                    onChange={() => toggleOption(option)}
                  />
                  <span className={styles.box} aria-hidden="true" />
                  <span className={styles.tileLabel}>{option}</span>
                </label>
              );
            })}
            <div
              className={`${styles.tile} ${styles.tileCustom}`}
              data-active={customFilled || undefined}
            >
              <span className={styles.box} aria-hidden="true" />
              <input
                ref={customOptionRef}
                type="text"
                className={styles.customInput}
                value={customOption}
                onChange={handleCustomOptionChange}
                placeholder={`${CUSTOM_OPTION_LABEL}…`}
                aria-label={CUSTOM_OPTION_LABEL}
              />
            </div>
          </div>
        )}

        {selectionAttempted && !hasSelection && (
          <span className={styles.selectionHint} role="alert">
            Выберите хотя бы одну позицию — или напишите свой вариант
          </span>
        )}

        <FormFooter ready={hasSelection} loading={loading} submitLabel="Далее" />
      </form>
    );
  }

  return (
    <form onSubmit={form.handleSubmit} noValidate className={layout.form}>
      <FormPerks items={['Менеджер свяжется с вами и рассчитает стоимость']} />

      {/* Что выбрали на первом шаге — под рукой: не приходится возвращаться, чтобы вспомнить */}
      <ul className={styles.summary} aria-label="Выбранные позиции">
        <li className={styles.summaryLabel}>Выбрано:</li>
        {summaryItems.map((item) => (
          <li key={item} className={styles.summaryChip}>
            {item}
          </li>
        ))}
      </ul>

      <div className={layout.grid}>
        <FormField
          label="Имя"
          required
          className={layout.fieldHalf}
          valid={form.valid('name')}
          error={form.error('name')}
        >
          <input
            ref={nameInputRef}
            type="text"
            name="name"
            required
            autoComplete="name"
            value={contacts.name}
            onChange={handleContactChange}
            placeholder="Ваше имя"
          />
        </FormField>
        <FormField
          label="Телефон"
          required
          className={layout.fieldHalf}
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
            value={contacts.phone}
            onChange={handleContactChange}
            placeholder="+7 (900) 123-45-67"
          />
        </FormField>
        <FormField
          label="Адрес или описание объекта"
          hint="необязательно"
          className={layout.fieldFull}
          valid={isFilled(contacts.address)}
        >
          <input
            type="text"
            name="address"
            autoComplete="street-address"
            value={contacts.address}
            onChange={handleContactChange}
            placeholder="Город, улица, дом или краткое описание"
          />
        </FormField>
        <FormField
          label="Комментарий"
          hint="необязательно"
          className={layout.fieldFull}
          valid={isFilled(contacts.comment)}
        >
          <textarea
            ref={autoGrowTextareaRef}
            name="comment"
            rows={1}
            value={contacts.comment}
            onChange={handleCommentChange}
            placeholder="Опишите задачу, пожелания…"
          />
        </FormField>
      </div>

      <FormFooter
        ready={form.ready}
        loading={loading}
        submitLabel="Отправить заявку"
        before={{ label: 'Назад', onClick: () => setStep(1) }}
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
