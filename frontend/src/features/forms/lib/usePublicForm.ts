import { useEffect, useRef, useState } from 'react';

import { clearFormDraft, saveFormDraft } from './form-draft';
import type { FormDraft } from './form-draft';

/** Название поля формы (ключ в объекте ошибок) */
export type FormFieldKey = string;

/** Куда поставить курсор после неудачной попытки отправить: поле или чекбокс согласия */
export type FormFocusTarget<TField extends FormFieldKey> = TField | 'consent';

export interface PublicFormOptions<TField extends FormFieldKey> {
  /** Ошибки заполнения по порядку полей; null — поле в порядке */
  errors: Record<TField, string | null>;
  /** Элемент, в который поставить курсор: поле или чекбокс согласия */
  focusTarget: (target: FormFocusTarget<TField>) => HTMLElement | null;
  loading?: boolean;
  /** Отправить готовую форму; true — принято (черновик после этого очищается) */
  onSubmit: () => Promise<boolean>;
  /** Незаконченная заявка: ключ в хранилище вкладки и текущие значения текстовых полей */
  draft?: { key: string; value: FormDraft };
}

export interface PublicForm<TField extends FormFieldKey> {
  /** Была попытка отправить — с этого момента показываем, что заполнено неверно */
  attempted: boolean;
  /** Можно отправлять: обязательное заполнено и есть согласие */
  ready: boolean;
  /** Текст ошибки поля после попытки отправить; undefined — ошибки нет или попытки не было */
  error: (field: TField) => string | undefined;
  /** Поле заполнено верно — зелёная рамка */
  valid: (field: TField) => boolean;
  consent: boolean;
  /** Попытка отправить без согласия: строка согласия подсвечена */
  consentAttention: boolean;
  onConsentChange: (checked: boolean) => void;
  handleSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
}

/**
 * Механика публичной формы (модалки сайта): подсказки и красные рамки — только после
 * попытки отправить; курсор встаёт в первое, что не готово; кнопка «оживает», когда всё
 * заполнено и есть согласие; согласие не восстанавливается из черновика — его дают заново.
 */
export function usePublicForm<TField extends FormFieldKey>({
  errors,
  focusTarget,
  loading = false,
  onSubmit,
  draft,
}: PublicFormOptions<TField>): PublicForm<TField> {
  const [attempt, setAttempt] = useState<{
    count: number;
    target: FormFocusTarget<TField> | null;
  }>({ count: 0, target: null });
  const [consent, setConsent] = useState(false);
  const [consentAttention, setConsentAttention] = useState(false);

  const attempted = attempt.count > 0;
  const firstInvalid = (Object.keys(errors) as TField[]).find((field) => errors[field]) ?? null;
  const ready = !firstInvalid && consent;

  // Курсор — в причину отказа эффектом: к этому моменту подсказки уже нарисованы,
  // и скринридер прочтёт их вместе с полем
  useEffect(() => {
    if (!attempt.target) return;
    focusTarget(attempt.target)?.focus();
  }, [attempt, focusTarget]);

  // Черновик пишем, только когда значения действительно изменились
  const draftKey = draft?.key;
  const draftValue = draft?.value;
  const savedDraftRef = useRef<string | null>(null);
  useEffect(() => {
    if (!draftKey || !draftValue) return;
    const serialized = JSON.stringify(draftValue);
    if (serialized === savedDraftRef.current) return;
    savedDraftRef.current = serialized;
    saveFormDraft(draftKey, draftValue);
  }, [draftKey, draftValue]);

  const submit = async () => {
    const sent = await onSubmit();
    // Черновик убираем, только когда заявку приняли: при ошибке поля останутся заполненными
    if (sent && draft) clearFormDraft(draft.key);
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;

    if (!consent) setConsentAttention(true);

    // Не готово: показываем, чего не хватает, — и остаёмся в форме
    const target: FormFocusTarget<TField> | null = firstInvalid ?? (consent ? null : 'consent');
    if (target) {
      setAttempt((prev) => ({ count: prev.count + 1, target }));
      return;
    }

    void submit();
  };

  return {
    attempted,
    ready,
    error: (field) => (attempted && errors[field] ? errors[field] : undefined),
    valid: (field) => !errors[field],
    consent,
    consentAttention,
    onConsentChange: (checked) => {
      setConsent(checked);
      if (checked) setConsentAttention(false);
    },
    handleSubmit,
  };
}
