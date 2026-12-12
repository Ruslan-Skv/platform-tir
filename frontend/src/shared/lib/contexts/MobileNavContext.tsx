'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';

import { type MobileNavLayout, getMobileNavLayout } from '@/shared/api/mobile-nav';
import { defaultMobileNavLayout } from '@/shared/constants/mobile-nav';

/**
 * Раскладка мобильного меню: какие кнопки в нижней панели, какие в «Прочее».
 * Задаётся в админке (Меню навигации → Мобильное меню) и хранится на бэкенде.
 */
const MobileNavContext = createContext<MobileNavLayout>(defaultMobileNavLayout);

export interface MobileNavProviderProps {
  children: React.ReactNode;
  /** Раскладка, загруженная на сервере (layout): при перезагрузке первый кадр уже с нужными кнопками. */
  initialLayout?: MobileNavLayout | null;
}

export function MobileNavProvider({ children, initialLayout }: MobileNavProviderProps) {
  // Бэкенд доступен — берём раскладку с сервера, перестроения меню нет. Недоступен —
  // остаёмся на раскладке по умолчанию, чтобы кнопки не менялись через ~0.5 с.
  const [layout, setLayout] = useState<MobileNavLayout>(initialLayout ?? defaultMobileNavLayout);

  useEffect(() => {
    let cancelled = false;
    // SSR-кэш мог устареть — уточняем актуальную раскладку. При ошибке оставляем текущую.
    getMobileNavLayout()
      .then((data) => {
        if (!cancelled) setLayout(data);
      })
      .catch(() => {
        /* остаёмся на текущей раскладке */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return <MobileNavContext.Provider value={layout}>{children}</MobileNavContext.Provider>;
}

export function useMobileNavLayout(): MobileNavLayout {
  return useContext(MobileNavContext);
}
