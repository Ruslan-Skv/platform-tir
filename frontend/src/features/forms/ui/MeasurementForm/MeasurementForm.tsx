'use client';

import { ArrowRightIcon, CheckBadgeIcon } from '@heroicons/react/24/outline';

import React, { useEffect, useRef, useState } from 'react';

import { SiteConsentField } from '@/features/site-consent';
import { getMeasurementFormOptions } from '@/shared/api/forms';
import { usePhoneLayout } from '@/shared/lib/hooks';
import { Button } from '@/shared/ui/Button';

import { clearFormDraft, loadFormDraft, saveFormDraft } from '../../lib/form-draft';
import type { MeasurementFormData } from '../../types/forms';
import { ChoiceChips, FormField, FormSelect } from '../shared';
import styles from './MeasurementForm.module.css';
import { type MeasurementDate, getMeasurementDates } from './measurement-dates';
import { getAddressError, getNameError, getPhoneError } from './measurement-validation';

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
  /** Возвращает, принята ли заявка: по успеху черновик очищается, по ошибке поля остаются заполненными */
  onSubmit: (data: MeasurementFormData) => Promise<boolean>;
  loading?: boolean;
}

/** Куда поставить курсор после неудачной попытки отправить — по порядку полей */
type FocusTarget = 'name' | 'phone' | 'address' | 'consent';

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

export const MeasurementForm: React.FC<MeasurementFormProps> = ({ onSubmit, loading = false }) => {
  // Даты считаются один раз — при открытии формы; по ним же сверяем дату из черновика
  const [dates] = useState(() => getMeasurementDates());
  const [formData, setFormData] = useState<MeasurementFormData>(() => createInitialState(dates));
  const [consent, setConsent] = useState(false);
  const [consentAttention, setConsentAttention] = useState(false);
  const [productTypes, setProductTypes] = useState<string[]>([]);
  /** Попытки отправить: сколько было и чему в последний раз не хватило */
  const [attempt, setAttempt] = useState<{ count: number; target: FocusTarget | null }>({
    count: 0,
    target: null,
  });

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

  // Незаполненная заявка переживает закрытие модалки: что введено — в черновике (согласие — нет)
  useEffect(() => {
    saveFormDraft(DRAFT_KEY, {
      name: formData.name,
      phone: formData.phone,
      address: formData.address,
      preferredDate: formData.preferredDate,
      productType: formData.productType ?? '',
      comments: formData.comments ?? '',
    });
  }, [formData]);

  // Телефон — короткая форма: без даты замера
  const isPhone = usePhoneLayout();

  const nameError = getNameError(formData.name);
  const phoneError = getPhoneError(formData.phone);
  const addressError = getAddressError(formData.address);
  // Подсказки показываем только после попытки отправить: до неё не отвлекаем того, кто ещё заполняет
  const attempted = attempt.count > 0;
  // Кнопка «оживает», когда заполнено обязательное и есть согласие
  const ready = !nameError && !phoneError && !addressError && consent;

  const displayProductTypes = productTypes.length > 0 ? productTypes : DEFAULT_PRODUCT_TYPES;

  // Курсор — в первое, что не готово (эффектом: к этому моменту подсказки уже нарисованы
  // и скринридер прочтёт их вместе с полем)
  useEffect(() => {
    if (!attempt.target) return;
    const element =
      attempt.target === 'name'
        ? nameInputRef.current
        : attempt.target === 'phone'
          ? phoneInputRef.current
          : attempt.target === 'address'
            ? addressInputRef.current
            : consentBlockRef.current?.querySelector<HTMLInputElement>('input[type="checkbox"]');
    element?.focus();
  }, [attempt]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  /** Комментарий по умолчанию в одну строку и растёт вместе с текстом */
  const handleCommentChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    handleChange(e);
    e.currentTarget.style.height = '';
    e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`;
  };

  /** Восстановленный из черновика комментарий — сразу во всю свою высоту */
  const handleCommentRef = (element: HTMLTextAreaElement | null) => {
    if (element) element.style.height = `${element.scrollHeight}px`;
  };

  const handleConsentChange = (checked: boolean) => {
    setConsent(checked);
    if (checked) setConsentAttention(false);
  };

  /** Отправить заявку. Черновик убираем, только когда её приняли: при ошибке поля останутся заполненными */
  const submit = async (data: MeasurementFormData) => {
    const sent = await onSubmit(data);
    if (sent) clearFormDraft(DRAFT_KEY);
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (loading) return;

    if (!consent) setConsentAttention(true);

    // Не готово: показываем, чего не хватает, — и остаёмся в форме
    const target: FocusTarget | null = nameError
      ? 'name'
      : phoneError
        ? 'phone'
        : addressError
          ? 'address'
          : !consent
            ? 'consent'
            : null;
    if (target) {
      setAttempt((prev) => ({ count: prev.count + 1, target }));
      return;
    }

    void submit({
      ...formData,
      address: formData.address.trim(),
      preferredDate: formData.preferredDate || DATE_TO_BE_AGREED,
    });
  };

  return (
    // noValidate: браузерное сообщение об ошибке не стилизовать, свои подсказки — ниже
    <form onSubmit={handleSubmit} noValidate className={styles.form}>
      <ul className={styles.perks}>
        <li>
          <CheckBadgeIcon className={styles.perksIcon} />
          Бесплатный выезд и замер
        </li>
        <li>
          <CheckBadgeIcon className={styles.perksIcon} />
          Расчёт стоимости
        </li>
      </ul>

      <div className={styles.grid}>
        <FormField
          label="Имя"
          required
          className={styles.fieldContact}
          valid={!nameError}
          error={attempted ? nameError : undefined}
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
          className={styles.fieldContact}
          valid={!phoneError}
          error={attempted ? phoneError : undefined}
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
          className={styles.fieldAddress}
          valid={!addressError}
          error={attempted ? addressError : undefined}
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
          className={styles.fieldHalf}
          placeholder="Не выбрано"
          valid={isFilled(formData.productType)}
          value={formData.productType ?? ''}
          onChange={(value) => setFormData((prev) => ({ ...prev, productType: value }))}
          options={[
            { value: '', label: 'Не выбрано' },
            ...displayProductTypes.map((type) => ({ value: type, label: type })),
          ]}
        />
        <FormField
          label="Комментарий"
          hint="необязательно"
          className={styles.fieldHalf}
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
          <FormField label="Желаемая дата замера" group className={styles.fieldDates}>
            <ChoiceChips
              name="preferredDate"
              label="Желаемая дата замера"
              clearable
              value={formData.preferredDate}
              onChange={(value) => setFormData((prev) => ({ ...prev, preferredDate: value }))}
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

      <div className={styles.footer}>
        <div ref={consentBlockRef}>
          <SiteConsentField
            checked={consent}
            onChange={handleConsentChange}
            className={
              consentAttention ? `${styles.consent} ${styles.consentAttention}` : styles.consent
            }
          />
          {consentAttention && (
            <span className={styles.consentHint} role="alert">
              Подтвердите согласие на обработку данных — без него мы не сможем принять заявку
            </span>
          )}
        </div>

        <div className={styles.actions}>
          {/* Пока форма не готова, кнопка выглядит неактивной, но клик по ней показывает подсказки */}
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
                Записаться на замер
                <ArrowRightIcon className={styles.submitArrow} />
              </span>
            )}
          </Button>
        </div>
      </div>
    </form>
  );
};
