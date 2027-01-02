import { EMPTY_COMPANY_PROFILE, fetchCompanyProfile } from '@/shared/api/company';

import { resolveOgImage } from './root-metadata';
import type { OgImage } from './root-metadata';

/**
 * «Мурманск» → «в Мурманске», «Москва» → «в Москве», «Санкт-Петербург» → «в Санкт-Петербурге».
 * Склоняется последнее слово по типовым окончаниям; нераспознанное окончание оставляем как есть
 * («в Сочи»). Пустой город → пустая строка.
 */
export function prepositionalCity(city: string): string {
  const trimmed = city.trim();
  if (!trimmed) return '';

  // Склоняем только последнее слово: дефис или пробел перед ним остаётся на месте
  const separatorIndex = Math.max(trimmed.lastIndexOf(' '), trimmed.lastIndexOf('-'));
  const head = separatorIndex >= 0 ? trimmed.slice(0, separatorIndex + 1) : '';
  const word = trimmed.slice(separatorIndex + 1);

  let formed: string;
  if (/ия$/u.test(word)) {
    formed = `${word.slice(0, -1)}и`;
  } else if (/(поль|ль)$/u.test(word)) {
    formed = `${word.slice(0, -1)}е`;
  } else if (/ь$/u.test(word)) {
    formed = `${word.slice(0, -1)}и`;
  } else if (/[ая]$/u.test(word)) {
    formed = `${word.slice(0, -1)}е`;
  } else if (/й$/u.test(word)) {
    formed = `${word.slice(0, -1)}е`;
  } else if (/ы$/u.test(word)) {
    formed = `${word.slice(0, -1)}ах`;
  } else if (/[бвгджзклмнпрстфхцчшщ]$/u.test(word)) {
    formed = `${word}е`;
  } else {
    formed = word;
  }

  return `в ${head}${formed}`;
}

export interface SiteTexts {
  /** Название компании из профиля; пусто, пока профиль не заполнен */
  siteName: string;
  /** Город с предлогом в предложном падеже («в Мурманске»); пусто, если город не указан */
  inCity: string;
  /** Карточка для соцсетей: загруженная в профиле или стандартная */
  ogImage: OgImage;
}

/** Название компании и город для описаний страниц (SSR; профиль читается с кэшем). */
export async function fetchSiteTexts(): Promise<SiteTexts> {
  const company = (await fetchCompanyProfile().catch(() => null)) ?? EMPTY_COMPANY_PROFILE;
  return {
    siteName: company.name.trim(),
    inCity: prepositionalCity(company.city),
    ogImage: resolveOgImage(company),
  };
}

/** «компании «Название»» — или просто «компании», если название не заполнено. */
export function companyMention(siteName: string, prefix = 'компании'): string {
  return siteName ? `${prefix} «${siteName}»` : prefix;
}
