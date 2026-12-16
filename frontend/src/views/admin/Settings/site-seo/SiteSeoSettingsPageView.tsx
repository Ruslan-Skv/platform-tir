'use client';

import React, { useCallback, useEffect, useState } from 'react';

import { getAdminSiteSeo, revalidateSiteSeoCache, updateAdminSiteSeo } from '@/shared/api/site-seo';
import { SITE_SEO_MAX_LENGTH, type SiteSeo } from '@/shared/types/site-seo';
import { AdminFormMessage } from '@/shared/ui/admin/AdminFormMessage';
import { useAdminSaveFeedback } from '@/shared/ui/admin/useAdminSaveFeedback';
import { SettingsSubPageView } from '@/views/admin/Settings/shared/SettingsSubPageView';

import styles from './SiteSeoSettingsPage.module.css';

type FormState = SiteSeo;

/** Сколько символов поиска обычно показывают в сниппете; длиннее он обрезает. */
const RECOMMENDED_LENGTH: Record<keyof SiteSeo, number> = {
  metaTitle: 60,
  metaDescription: 160,
};

type SeoFieldProps = {
  id: string;
  label: string;
  hint: string;
  value: string;
  maxLength: number;
  recommendedLength: number;
  multiline?: boolean;
  onChange: (value: string) => void;
};

/** Поле с подсказкой и счётчиком знаков — ориентиром, сколько текста попадёт в сниппет. */
function SeoField({
  id,
  label,
  hint,
  value,
  maxLength,
  recommendedLength,
  multiline = false,
  onChange,
}: SeoFieldProps) {
  const length = value.length;
  const overRecommended = length > recommendedLength;
  const counterClassName = overRecommended
    ? `${styles.counter} ${styles.counterOver}`
    : styles.counter;

  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      {multiline ? (
        <textarea
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={3}
          maxLength={maxLength}
          required
        />
      ) : (
        <input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={maxLength}
          required
        />
      )}
      <div className={styles.meta}>
        <span>{hint}</span>
        <span className={counterClassName}>
          {overRecommended
            ? `${length} — длиннее рекомендованных ${recommendedLength}`
            : `${length} из рекомендуемых ${recommendedLength}`}
        </span>
      </div>
    </div>
  );
}

export function SiteSeoSettingsPageView() {
  const [form, setForm] = useState<FormState | null>(null);
  const [defaults, setDefaults] = useState<FormState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const { saveNoticeVisible, errorMessage, showSaveSuccess, showSaveError, resetSaveFeedback } =
    useAdminSaveFeedback();

  const load = useCallback(async () => {
    try {
      const data = await getAdminSiteSeo();
      setForm({ metaTitle: data.metaTitle, metaDescription: data.metaDescription });
      setDefaults(data.defaults);
    } catch (err) {
      console.error(err);
      setForm(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const updateField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form) return;
    setSaving(true);
    resetSaveFeedback();
    try {
      await updateAdminSiteSeo({
        metaTitle: form.metaTitle.trim(),
        metaDescription: form.metaDescription.trim(),
      });
      showSaveSuccess();
      revalidateSiteSeoCache();
      await load();
    } catch (err) {
      showSaveError(err instanceof Error ? err.message : 'Ошибка сохранения');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <SettingsSubPageView title="SEO главной страницы">
        <p className={styles.loading}>Загрузка...</p>
      </SettingsSubPageView>
    );
  }

  if (!form) {
    return (
      <SettingsSubPageView title="SEO главной страницы">
        <AdminFormMessage type="error">Не удалось загрузить настройки</AdminFormMessage>
      </SettingsSubPageView>
    );
  }

  return (
    <SettingsSubPageView
      title="SEO главной страницы"
      subtitle="Как главная страница выглядит в результатах поиска. Остальные страницы задают заголовок сами."
      saveNoticeVisible={saveNoticeVisible}
      headerActions={
        <button
          data-admin-mutation
          type="submit"
          form="site-seo-form"
          disabled={saving}
          className={styles.submitButton}
        >
          {saving ? 'Сохранение...' : 'Сохранить'}
        </button>
      }
    >
      {errorMessage ? <AdminFormMessage type="error">{errorMessage}</AdminFormMessage> : null}

      <form id="site-seo-form" onSubmit={handleSubmit} className={styles.form}>
        <SeoField
          id="site-seo-meta-title"
          label="Заголовок (title)"
          hint="Ссылка на сайт в результатах поиска и название вкладки браузера."
          value={form.metaTitle}
          maxLength={SITE_SEO_MAX_LENGTH.metaTitle}
          recommendedLength={RECOMMENDED_LENGTH.metaTitle}
          onChange={(value) => updateField('metaTitle', value)}
        />

        <SeoField
          id="site-seo-meta-description"
          label="Описание (description)"
          hint="Текст под ссылкой в результатах поиска. Поисковик может подставить вместо него фрагмент текста со страницы."
          value={form.metaDescription}
          maxLength={SITE_SEO_MAX_LENGTH.metaDescription}
          recommendedLength={RECOMMENDED_LENGTH.metaDescription}
          multiline
          onChange={(value) => updateField('metaDescription', value)}
        />

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.defaultsButton}
            disabled={saving || !defaults}
            onClick={() => defaults && setForm({ ...defaults })}
          >
            Вернуть значения по умолчанию
          </button>
          <span className={styles.actionsHint}>
            Значения подставятся в поля — сохраните, чтобы применить.
          </span>
        </div>
      </form>
    </SettingsSubPageView>
  );
}
