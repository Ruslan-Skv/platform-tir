'use client';

import React, { useCallback, useEffect, useState } from 'react';

import {
  getAdminCompanyProfile,
  revalidateCompanyProfileCache,
  updateAdminCompanyProfile,
} from '@/shared/api/company';
import { useSitePublicConfig } from '@/shared/lib/contexts/SitePublicConfigContext';
import {
  type AdminCompanyProfile,
  type UpdateCompanyProfile,
} from '@/shared/types/company-profile';
import { AdminFormMessage } from '@/shared/ui/admin/AdminFormMessage';
import { useAdminSaveFeedback } from '@/shared/ui/admin/useAdminSaveFeedback';
import { SettingsSubPageView } from '@/views/admin/Settings/shared/SettingsSubPageView';

import sharedStyles from '../shared/SettingsPage.module.css';
import { CompanyIdentityFields, type CompanyTextForm } from './CompanyIdentityFields';
import {
  COMPANY_IMAGE_FIELD_KEYS,
  CompanyImageField,
  type CompanyImageFieldKey,
} from './CompanyImageField';
import styles from './CompanySettingsPage.module.css';
import { COMPANY_LABELS } from './labels';

type FormState = CompanyTextForm & Record<CompanyImageFieldKey, string>;

/** Нет строки профиля — бэкенд отдаёт дату 1970 года; её не показываем. */
function hasRealUpdateDate(iso: string): boolean {
  const time = new Date(iso).getTime();
  return Number.isFinite(time) && time > 0;
}

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeStyle: 'short' }).format(
    new Date(iso)
  );
}

function toForm(profile: AdminCompanyProfile): FormState {
  return {
    name: profile.name,
    shortName: profile.shortName,
    city: profile.city,
    phone: profile.phone,
    email: profile.email,
    domain: profile.configuredDomain,
    logoUrl: profile.logoUrl ?? '',
    logoDarkUrl: profile.logoDarkUrl ?? '',
    faviconUrl: profile.faviconUrl ?? '',
    icon192Url: profile.icon192Url ?? '',
    icon512Url: profile.icon512Url ?? '',
    ogImageUrl: profile.ogImageUrl ?? '',
    yandexMetrikaCounterId: profile.yandexMetrikaCounterId ?? '',
  };
}

export function CompanySettingsPageView() {
  const [form, setForm] = useState<FormState | null>(null);
  const [savedProfile, setSavedProfile] = useState<AdminCompanyProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const { setCompany } = useSitePublicConfig();
  const { saveNoticeVisible, errorMessage, showSaveSuccess, showSaveError, resetSaveFeedback } =
    useAdminSaveFeedback();

  const load = useCallback(async () => {
    try {
      const data = await getAdminCompanyProfile();
      setForm(toForm(data));
      setSavedProfile(data);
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

  const updateField = (key: keyof FormState, value: string) => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form) return;
    setSaving(true);
    resetSaveFeedback();
    try {
      const payload: UpdateCompanyProfile = {
        ...form,
        name: form.name.trim(),
        shortName: form.shortName.trim(),
        city: form.city.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        domain: form.domain.trim(),
        yandexMetrikaCounterId: form.yandexMetrikaCounterId.trim(),
      };
      const saved = await updateAdminCompanyProfile(payload);
      setForm(toForm(saved));
      setSavedProfile(saved);
      // Бренд обновляется в шапке и сайдбаре сразу, а в metadata и манифесте — после сброса кэша
      setCompany(saved);
      revalidateCompanyProfileCache();
      showSaveSuccess();
    } catch (err) {
      showSaveError(err instanceof Error ? err.message : COMPANY_LABELS.saveError);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <SettingsSubPageView title={COMPANY_LABELS.title}>
        <p className={styles.loading}>Загрузка...</p>
      </SettingsSubPageView>
    );
  }

  if (!form) {
    return (
      <SettingsSubPageView title={COMPANY_LABELS.title}>
        <AdminFormMessage type="error">{COMPANY_LABELS.loadError}</AdminFormMessage>
      </SettingsSubPageView>
    );
  }

  const updatedAuthor = savedProfile?.updatedBy
    ? [savedProfile.updatedBy.firstName, savedProfile.updatedBy.lastName].filter(Boolean).join(' ')
    : '';

  return (
    <SettingsSubPageView
      title={COMPANY_LABELS.title}
      subtitle={COMPANY_LABELS.subtitle}
      saveNoticeVisible={saveNoticeVisible}
      headerActions={
        <button
          data-admin-mutation
          type="submit"
          form="company-profile-form"
          disabled={saving}
          className={styles.submitButton}
        >
          {saving ? COMPANY_LABELS.saving : COMPANY_LABELS.save}
        </button>
      }
    >
      {errorMessage ? <AdminFormMessage type="error">{errorMessage}</AdminFormMessage> : null}

      <form id="company-profile-form" onSubmit={handleSubmit} className={styles.form}>
        <section className={styles.section}>
          <h2 className={sharedStyles.sectionTitle}>{COMPANY_LABELS.sections.identity}</h2>
          <CompanyIdentityFields
            form={form}
            savedDomain={savedProfile?.domain}
            onChange={updateField}
          />
        </section>

        <section className={styles.section}>
          <h2 className={sharedStyles.sectionTitle}>{COMPANY_LABELS.sections.images}</h2>
          <p className={styles.sectionHint}>{COMPANY_LABELS.imagesHint}</p>
          <div className={styles.imageGrid}>
            {COMPANY_IMAGE_FIELD_KEYS.map((key) => (
              <CompanyImageField
                key={key}
                id={`company-profile-${key}`}
                label={COMPANY_LABELS.images[key].label}
                hint={COMPANY_LABELS.images[key].hint}
                value={form[key]}
                onChange={(url) => updateField(key, url)}
                onError={showSaveError}
              />
            ))}
          </div>
        </section>
      </form>

      {savedProfile && hasRealUpdateDate(savedProfile.updatedAt) ? (
        <p className={styles.updatedAt}>
          {COMPANY_LABELS.updatedAt} {formatDateTime(savedProfile.updatedAt)}
          {updatedAuthor ? `, ${updatedAuthor}` : ''}
        </p>
      ) : null}
    </SettingsSubPageView>
  );
}
