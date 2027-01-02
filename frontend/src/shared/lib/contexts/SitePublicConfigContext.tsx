'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { EMPTY_COMPANY_PROFILE, toCompanyProfile } from '@/shared/api/company';
import { getSitePublicConfig } from '@/shared/api/site-public';
import type { MobileViewVariant, SitePublicDecoration } from '@/shared/api/site-public';
import { formatContactPhoneHref } from '@/shared/lib/contacts';
import { normalizeInstanceModules } from '@/shared/lib/instance-modules';
import type { CompanyProfile } from '@/shared/types/company-profile';
import {
  ALL_MODULES_ENABLED,
  type EffectiveInstanceModules,
} from '@/shared/types/instance-modules';

export type PublicHeaderVariant = 'classic' | 'sticky';

export interface SitePublicConfigState {
  rolesShowAdminLinkDesktop: string[];
  rolesShowAdminLinkMobile: string[];
  headerVariant: PublicHeaderVariant;
  /**
   * Вариант отображения меню на телефоне (≤768px): classic — сплошные шапка и нижнее меню;
   * floating — при прокрутке они превращаются в «пилюли» с матовым стеклом.
   */
  mobileViewVariant: MobileViewVariant;
  /** Активные украшения публичного сайта (снег и т.п.). */
  decorations: SitePublicDecoration[];
  /** Профиль компании: название, контакты, домен, логотипы. */
  company: CompanyProfile;
  /** Выключенные модули: их разделы скрыты на сайте и в сайдбаре админки. */
  modules: EffectiveInstanceModules;
  isLoading: boolean;
  error: Error | null;
}

const defaultValue: SitePublicConfigState = {
  rolesShowAdminLinkDesktop: [],
  rolesShowAdminLinkMobile: [],
  headerVariant: 'classic',
  mobileViewVariant: 'classic',
  decorations: [],
  company: EMPTY_COMPANY_PROFILE,
  modules: ALL_MODULES_ENABLED,
  isLoading: true,
  error: null,
};

export interface SitePublicConfigContextValue extends SitePublicConfigState {
  /** Профиль компании после сохранения в админке — бренд обновляется без перезагрузки. */
  setCompany: (company: CompanyProfile) => void;
  /** Модули после изменения в админке — сайдбар обновляется без перезагрузки. */
  setModules: (modules: EffectiveInstanceModules) => void;
}

const NOOP = () => {};

const SitePublicConfigContext = createContext<SitePublicConfigContextValue>({
  ...defaultValue,
  setCompany: NOOP,
  setModules: NOOP,
});

export function SitePublicConfigProvider({
  children,
  initialCompany,
  initialModules,
}: {
  children: React.ReactNode;
  /** Профиль, прочитанный на сервере: бренд виден сразу в HTML, без мигания после гидратации. */
  initialCompany?: CompanyProfile;
  /** Модули, прочитанные на сервере: сайдбар админки сразу без выключенных разделов. */
  initialModules?: EffectiveInstanceModules;
}) {
  const [state, setState] = useState<SitePublicConfigState>(() => ({
    ...defaultValue,
    company: initialCompany ?? EMPTY_COMPANY_PROFILE,
    modules: initialModules ?? ALL_MODULES_ENABLED,
  }));

  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, isLoading: true, error: null }));
    getSitePublicConfig()
      .then((data) => {
        if (!cancelled) {
          const desktop = data.rolesShowAdminLinkDesktop ?? data.rolesShowAdminLink ?? [];
          const mobile = data.rolesShowAdminLinkMobile ?? data.rolesShowAdminLink ?? desktop;
          setState((s) => ({
            rolesShowAdminLinkDesktop: desktop,
            rolesShowAdminLinkMobile: mobile,
            headerVariant: data.headerVariant === 'sticky' ? 'sticky' : 'classic',
            // Бэкенд старее и не знает варианта — телефон показывается как раньше
            mobileViewVariant: data.mobileViewVariant === 'floating' ? 'floating' : 'classic',
            decorations: data.decorations ?? [],
            // Старый бэкенд не отдаёт профиль — остаётся полученный на сервере
            company: toCompanyProfile(data.company) ?? s.company,
            // Старый бэкенд не отдаёт модули — остаётся прочитанное на сервере
            modules: data.modules ? normalizeInstanceModules(data.modules) : s.modules,
            isLoading: false,
            error: null,
          }));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          // Профиль, полученный на сервере, не затираем: название и логотип уже показаны
          setState((s) => ({
            rolesShowAdminLinkDesktop: [],
            rolesShowAdminLinkMobile: [],
            headerVariant: 'classic',
            mobileViewVariant: 'classic',
            decorations: [],
            company: s.company,
            modules: s.modules,
            isLoading: false,
            error: err instanceof Error ? err : new Error(String(err)),
          }));
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const setCompany = useCallback((company: CompanyProfile) => {
    setState((s) => ({ ...s, company }));
  }, []);

  const setModules = useCallback((modules: EffectiveInstanceModules) => {
    setState((s) => ({ ...s, modules }));
  }, []);

  const value = useMemo(
    () => ({ ...state, setCompany, setModules }),
    [state, setCompany, setModules]
  );

  return (
    <SitePublicConfigContext.Provider value={value}>{children}</SitePublicConfigContext.Provider>
  );
}

export function useSitePublicConfig(): SitePublicConfigContextValue {
  return useContext(SitePublicConfigContext);
}

/** Профиль компании (название, контакты, логотипы); вне провайдера — пустой профиль. */
export function useCompanyProfile(): CompanyProfile {
  return useSitePublicConfig().company;
}

/** Выключенные модули экземпляра; вне провайдера — все включены. */
export function useInstanceModules(): EffectiveInstanceModules {
  return useSitePublicConfig().modules;
}

export interface CompanyContacts {
  phone: string;
  email: string;
  /** Ссылка tel: из номера профиля; пусто, если телефон не указан */
  phoneHref: string;
  /** «г. Мурманск» — подпись локации в шапке; пусто, если город не указан */
  cityLabel: string;
}

/** Контакты компании из профиля — для шапки, подвала и пустых состояний («звоните, пишите»). */
export function useCompanyContacts(): CompanyContacts {
  const { phone, email, city } = useCompanyProfile();
  return useMemo(() => {
    const cleanPhone = phone.trim();
    const cleanCity = city.trim();
    return {
      phone: cleanPhone,
      email: email.trim(),
      phoneHref: cleanPhone ? formatContactPhoneHref(cleanPhone) : '',
      cityLabel: cleanCity ? `г. ${cleanCity}` : '',
    };
  }, [phone, email, city]);
}

/** Попадает ли текущий момент в период показа украшения (границы необязательны). */
export function isSiteDecorationWithinPeriod(
  decoration: SitePublicDecoration,
  now: number = Date.now()
): boolean {
  if (decoration.startsAt && new Date(decoration.startsAt).getTime() > now) return false;
  if (decoration.endsAt && new Date(decoration.endsAt).getTime() < now) return false;
  return true;
}

/** Коды украшений, которые сейчас нужно показывать (включены и в пределах периода). */
export function useActiveSiteDecorations(): string[] {
  const { decorations } = useSitePublicConfig();
  return useMemo(() => {
    const now = Date.now();
    return decorations
      .filter((decoration) => isSiteDecorationWithinPeriod(decoration, now))
      .map((decoration) => decoration.code);
  }, [decorations]);
}

/** Активное украшение по коду (с вариантом) либо null — если выключено или вне периода. */
export function useActiveSiteDecoration(code: string): SitePublicDecoration | null {
  const { decorations } = useSitePublicConfig();
  return useMemo(() => {
    const now = Date.now();
    return (
      decorations.find(
        (decoration) => decoration.code === code && isSiteDecorationWithinPeriod(decoration, now)
      ) ?? null
    );
  }, [decorations, code]);
}

export type AdminLinkViewport = 'desktop' | 'mobile';

export function useAdminLinkVisible(
  viewport: AdminLinkViewport = 'desktop'
): (userRole: string | undefined) => boolean {
  const { rolesShowAdminLinkDesktop, rolesShowAdminLinkMobile } = useSitePublicConfig();
  const roles = viewport === 'desktop' ? rolesShowAdminLinkDesktop : rolesShowAdminLinkMobile;
  return useCallback(
    (userRole: string | undefined) => {
      if (!userRole) return false;
      if (roles.length === 0) return false;
      return roles.includes(userRole);
    },
    [roles]
  );
}
