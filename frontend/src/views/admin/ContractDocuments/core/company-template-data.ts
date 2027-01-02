import { useEffect } from 'react';

import { useCompanyProfile } from '@/shared/lib/contexts/SitePublicConfigContext';
import { prepositionalCity } from '@/shared/lib/seo';
import type { CompanyProfile } from '@/shared/types/company-profile';

/**
 * Данные профиля компании для плейсхолдеров `{{company.*}}` в шаблонах документов:
 * сайт, почта, город — те же, что в «Настройки → Компания и бренд».
 */
export interface CompanyTemplateData {
  name: string;
  shortName: string;
  /** Домен без протокола */
  domain: string;
  /** Адрес сайта с протоколом */
  siteUrl: string;
  email: string;
  phone: string;
  city: string;
  /** Город в предложном падеже с предлогом («в Мурманске») */
  inCity: string;
  /** Адрес Политики конфиденциальности на сайте */
  privacyPolicyUrl: string;
}

const EMPTY_COMPANY_TEMPLATE_DATA: CompanyTemplateData = {
  name: '',
  shortName: '',
  domain: '',
  siteUrl: '',
  email: '',
  phone: '',
  city: '',
  inCity: '',
  privacyPolicyUrl: '',
};

// Профиль компании — общий для всего приложения, как переменные окружения. Шаблонные данные
// собираются чистой функцией (packageFormForTemplate) вне React, поэтому профиль храним
// в модуле, а хук в корне админки держит его актуальным.
let current: CompanyTemplateData = EMPTY_COMPANY_TEMPLATE_DATA;

/** Профиль → данные для плейсхолдеров; пустые поля остаются пустыми. */
export function toCompanyTemplateData(company: CompanyProfile): CompanyTemplateData {
  const siteUrl = company.siteUrl.trim().replace(/\/+$/, '');
  const city = company.city.trim();
  return {
    name: company.name.trim(),
    shortName: company.shortName.trim(),
    domain: company.domain.trim(),
    siteUrl,
    email: company.email.trim(),
    phone: company.phone.trim(),
    city,
    inCity: prepositionalCity(city),
    privacyPolicyUrl: siteUrl ? `${siteUrl}/auth/privacy-policy` : '',
  };
}

/** Устанавливает профиль для плейсхолдеров (null — сбросить в пустой). */
export function setCompanyTemplateData(data: CompanyTemplateData | null): void {
  current = data ?? EMPTY_COMPANY_TEMPLATE_DATA;
}

/** Текущий профиль для подстановки в шаблоны. */
export function getCompanyTemplateData(): CompanyTemplateData {
  return current;
}

/** Держит профиль компании в плейсхолдерах `{{company.*}}` актуальным; монтируется один раз в админке. */
export function useCompanyTemplateDataSync(): void {
  const company = useCompanyProfile();

  useEffect(() => {
    setCompanyTemplateData(toCompanyTemplateData(company));
  }, [company]);
}
