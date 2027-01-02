'use client';

import React, { useCallback, useEffect, useState } from 'react';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import {
  getAdminCompanyProfile,
  revalidateCompanyProfileCache,
  updateAdminCompanyProfile,
} from '@/shared/api/company';
import { getAdminSellerLegal, updateAdminSellerLegal } from '@/shared/api/seller-legal';
import { dismissInstanceSetupForSession } from '@/shared/config/instance-setup';
import { useSitePublicConfig } from '@/shared/lib/contexts/SitePublicConfigContext';
import {
  type AdminCompanyProfile,
  type UpdateCompanyProfile,
} from '@/shared/types/company-profile';
import { AdminFormMessage } from '@/shared/ui/admin/AdminFormMessage';
import { useAdminSaveFeedback } from '@/shared/ui/admin/useAdminSaveFeedback';
import {
  SellerLegalFormFields,
  type SellerLegalFormState,
} from '@/views/admin/Settings/seller-legal/SellerLegalFormFields';
import { SettingsSubPageView } from '@/views/admin/Settings/shared/SettingsSubPageView';

import sellerStyles from '../../seller-legal/SellerLegalSettingsPage.module.css';
import sharedStyles from '../../shared/SettingsPage.module.css';
import { CompanyIdentityFields, type CompanyTextForm } from '../CompanyIdentityFields';
import {
  COMPANY_IMAGE_FIELD_KEYS,
  CompanyImageField,
  type CompanyImageFieldKey,
} from '../CompanyImageField';
import companyStyles from '../CompanySettingsPage.module.css';
import { COMPANY_LABELS } from '../labels';
import styles from './InstanceSetupPage.module.css';
import { SetupStepper } from './SetupStepper';
import { SETUP_LABELS } from './labels';

type CompanyForm = CompanyTextForm & Record<CompanyImageFieldKey, string>;
type StepIndex = 0 | 1 | 2 | 3;

const LAST_STEP: StepIndex = 3;
const ADMIN_HOME_PATH = '/admin';
const COMPANY_SETTINGS_PATH = '/admin/settings/company';
const STEP_FORM_IDS: Record<Exclude<StepIndex, typeof LAST_STEP>, string> = {
  0: 'setup-company-form',
  1: 'setup-brand-form',
  2: 'setup-seller-form',
};

function toCompanyForm(profile: AdminCompanyProfile): CompanyForm {
  const images = {} as Record<CompanyImageFieldKey, string>;
  for (const key of COMPANY_IMAGE_FIELD_KEYS) images[key] = profile[key] ?? '';
  return {
    name: profile.name,
    shortName: profile.shortName,
    city: profile.city,
    phone: profile.phone,
    email: profile.email,
    domain: profile.configuredDomain,
    yandexMetrikaCounterId: profile.yandexMetrikaCounterId ?? '',
    ...images,
  };
}

/** Пока реквизитов нет: телефон и почта — контакты компании из первого шага. */
function toEmptySellerForm(company: AdminCompanyProfile): SellerLegalFormState {
  return {
    pageTitle: 'Информация о продавце',
    legalName: '',
    entityType: 'IP',
    inn: '',
    ogrn: '',
    legalAddress: '',
    phone: company.phone,
    email: company.email,
    isPublished: true,
  };
}

/** Текстовые поля обрезаны, изображения уходят как есть. */
function toCompanyPayload(form: CompanyForm): UpdateCompanyProfile {
  return {
    ...form,
    name: form.name.trim(),
    shortName: form.shortName.trim(),
    city: form.city.trim(),
    phone: form.phone.trim(),
    email: form.email.trim(),
    domain: form.domain.trim(),
    yandexMetrikaCounterId: form.yandexMetrikaCounterId.trim(),
  };
}

export function InstanceSetupPageView() {
  const router = useRouter();
  const { setCompany } = useSitePublicConfig();
  const { saveNoticeVisible, errorMessage, showSaveError, resetSaveFeedback } =
    useAdminSaveFeedback();
  const [companyForm, setCompanyForm] = useState<CompanyForm | null>(null);
  const [sellerForm, setSellerForm] = useState<SellerLegalFormState | null>(null);
  const [savedDomain, setSavedDomain] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState<StepIndex>(0);
  const [reachedStep, setReachedStep] = useState<StepIndex>(0);

  const load = useCallback(async () => {
    try {
      const [company, seller] = await Promise.all([
        getAdminCompanyProfile(),
        // Реквизиты — необязательный шаг: ошибка их загрузки не должна блокировать мастер
        getAdminSellerLegal().catch(() => null),
      ]);
      setCompanyForm(toCompanyForm(company));
      setSavedDomain(company.domain);
      setSellerForm(
        seller
          ? {
              pageTitle: seller.pageTitle,
              legalName: seller.legalName,
              entityType: seller.entityType,
              inn: seller.inn,
              ogrn: seller.ogrn,
              legalAddress: seller.legalAddress,
              phone: seller.phone,
              email: seller.email,
              // Пока реквизиты не публиковали, мастер публикует их сам — в этом его смысл
              isPublished: seller.isConfigured ? seller.isPublished : true,
            }
          : toEmptySellerForm(company)
      );
    } catch (err) {
      console.error(err);
      setCompanyForm(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const updateCompanyField = (key: keyof CompanyForm, value: string) => {
    setCompanyForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const updateSellerField = <K extends keyof SellerLegalFormState>(
    key: K,
    value: SellerLegalFormState[K]
  ) => {
    setSellerForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const goTo = (next: StepIndex) => {
    setStep(next);
    setReachedStep((reached) => (next > reached ? next : reached));
    resetSaveFeedback();
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  };

  /** Сохраняет профиль компании (шаги 1 и 2); при успехе формы заполняются ответом сервера. */
  const saveCompany = async (): Promise<boolean> => {
    if (!companyForm) return false;
    setSaving(true);
    resetSaveFeedback();
    try {
      const saved = await updateAdminCompanyProfile(toCompanyPayload(companyForm));
      setCompanyForm(toCompanyForm(saved));
      setSavedDomain(saved.domain);
      // Бренд обновляется в шапке и сайдбаре сразу, а в metadata и манифесте — после сброса кэша
      setCompany(saved);
      revalidateCompanyProfileCache();
      return true;
    } catch (err) {
      showSaveError(err instanceof Error ? err.message : SETUP_LABELS.saveError);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const submitCompany = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!companyForm?.name.trim() || !companyForm.city.trim()) return;
    if (await saveCompany()) goTo(1);
  };

  const submitBrand = async (event: React.FormEvent) => {
    event.preventDefault();
    if (await saveCompany()) goTo(2);
  };

  const submitSeller = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!sellerForm) return;
    setSaving(true);
    resetSaveFeedback();
    try {
      await updateAdminSellerLegal(sellerForm);
      goTo(LAST_STEP);
    } catch (err) {
      showSaveError(err instanceof Error ? err.message : SETUP_LABELS.saveError);
    } finally {
      setSaving(false);
    }
  };

  const finishLater = () => {
    dismissInstanceSetupForSession();
    router.push(ADMIN_HOME_PATH);
  };

  if (loading) {
    return (
      <SettingsSubPageView title={SETUP_LABELS.title}>
        <p className={companyStyles.loading}>{SETUP_LABELS.loading}</p>
      </SettingsSubPageView>
    );
  }

  if (!companyForm || !sellerForm) {
    return (
      <SettingsSubPageView title={SETUP_LABELS.title}>
        <AdminFormMessage type="error">{SETUP_LABELS.loadError}</AdminFormMessage>
      </SettingsSubPageView>
    );
  }

  const headerActions = (
    <div className={styles.headerActions}>
      {step > 0 ? (
        <button
          type="button"
          className={companyStyles.secondaryButton}
          disabled={saving}
          onClick={() => goTo((step - 1) as StepIndex)}
        >
          {SETUP_LABELS.back}
        </button>
      ) : null}
      {step === LAST_STEP ? (
        <button
          type="button"
          className={companyStyles.submitButton}
          onClick={() => router.push(ADMIN_HOME_PATH)}
        >
          {SETUP_LABELS.finish}
        </button>
      ) : (
        <button
          data-admin-mutation
          type="submit"
          form={STEP_FORM_IDS[step as Exclude<StepIndex, typeof LAST_STEP>]}
          className={companyStyles.submitButton}
          disabled={saving}
        >
          {saving ? SETUP_LABELS.saving : SETUP_LABELS.next}
        </button>
      )}
    </div>
  );

  const renderStep = () => {
    switch (step) {
      case 0:
        return (
          <form id={STEP_FORM_IDS[0]} onSubmit={submitCompany} className={companyStyles.form}>
            <p className={companyStyles.sectionHint}>{SETUP_LABELS.company.hint}</p>
            <CompanyIdentityFields
              form={companyForm}
              savedDomain={savedDomain}
              onChange={updateCompanyField}
              idPrefix="setup-company"
              requireCity
            />
          </form>
        );
      case 1:
        return (
          <form id={STEP_FORM_IDS[1]} onSubmit={submitBrand} className={companyStyles.form}>
            <p className={companyStyles.sectionHint}>{SETUP_LABELS.imagesHint}</p>
            <div className={companyStyles.imageGrid}>
              {COMPANY_IMAGE_FIELD_KEYS.map((key) => (
                <CompanyImageField
                  key={key}
                  id={`setup-${key}`}
                  label={COMPANY_LABELS.images[key].label}
                  hint={COMPANY_LABELS.images[key].hint}
                  value={companyForm[key]}
                  onChange={(url) => updateCompanyField(key, url)}
                  onError={showSaveError}
                />
              ))}
            </div>
          </form>
        );
      case 2:
        return (
          <form id={STEP_FORM_IDS[2]} onSubmit={submitSeller} className={sellerStyles.form}>
            <p className={companyStyles.sectionHint}>{SETUP_LABELS.seller.hint}</p>
            <SellerLegalFormFields form={sellerForm} onChange={updateSellerField} />
            <button type="button" className={styles.skipLink} onClick={() => goTo(LAST_STEP)}>
              {SETUP_LABELS.skip}
            </button>
          </form>
        );
      default:
        return (
          <section className={companyStyles.section}>
            <h2 className={sharedStyles.sectionTitle}>{SETUP_LABELS.done.title}</h2>
            <p className={companyStyles.sectionHint}>{SETUP_LABELS.done.text}</p>
            <ul className={styles.summary}>
              <li className={styles.summaryItem}>
                <span>{SETUP_LABELS.done.company}</span>
                <span className={styles.summaryValue}>
                  {companyForm.name}
                  {companyForm.city.trim() ? `, ${companyForm.city.trim()}` : ''}
                </span>
              </li>
              <li className={styles.summaryItem}>
                <span>{SETUP_LABELS.done.brand}</span>
                <span className={styles.summaryValue}>
                  {companyForm.logoUrl || companyForm.logoDarkUrl
                    ? SETUP_LABELS.done.brandUploaded
                    : SETUP_LABELS.done.brandDefault}
                </span>
              </li>
              <li className={styles.summaryItem}>
                <span>{SETUP_LABELS.done.seller}</span>
                <span className={styles.summaryValue}>
                  {sellerForm.legalName.trim() || SETUP_LABELS.done.notFilled}
                </span>
              </li>
            </ul>
            <nav className={styles.nextSteps} aria-label={SETUP_LABELS.done.nextStepsAriaLabel}>
              {SETUP_LABELS.done.nextSteps.map((item) => (
                <Link key={item.href} href={item.href} className={styles.nextStep}>
                  <span className={styles.nextStepLabel}>{item.label}</span>
                  <span className={styles.nextStepHint}>{item.hint}</span>
                </Link>
              ))}
            </nav>
          </section>
        );
    }
  };

  return (
    <SettingsSubPageView
      title={SETUP_LABELS.title}
      subtitle={SETUP_LABELS.subtitle}
      saveNoticeVisible={saveNoticeVisible}
      backLink={{ href: COMPANY_SETTINGS_PATH, label: COMPANY_LABELS.title }}
      headerActions={headerActions}
    >
      {errorMessage ? <AdminFormMessage type="error">{errorMessage}</AdminFormMessage> : null}

      <SetupStepper
        current={step}
        reachedStep={reachedStep}
        onSelect={(index) => goTo(index as StepIndex)}
      />

      <div className={styles.stepBody}>{renderStep()}</div>

      {step !== LAST_STEP ? (
        <p className={styles.laterRow}>
          <button type="button" className={styles.laterLink} onClick={finishLater}>
            {SETUP_LABELS.later}
          </button>
        </p>
      ) : null}
    </SettingsSubPageView>
  );
}
