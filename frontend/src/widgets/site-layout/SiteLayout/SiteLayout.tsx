'use client';

import React, { createContext } from 'react';

import { UserAuthProvider } from '@/features/auth/context/UserAuthContext';
import { MobileCatalogColumnsSync } from '@/features/catalog';
import { FormModals, FormProvider } from '@/features/forms';
import { PWAUpdatePrompt } from '@/features/pwa';
import {
  SiteFeedbackModal,
  SiteFeedbackProvider,
  SitePlatformFeedbackButton,
} from '@/features/site-feedback';
import { useTheme } from '@/features/theme';
import { ApprovedOrderGuardProvider } from '@/shared/lib/contexts/ApprovedOrderGuardContext';
import { CompareProvider } from '@/shared/lib/contexts/CompareContext';
import {
  SitePublicConfigProvider,
  useSitePublicConfig,
} from '@/shared/lib/contexts/SitePublicConfigContext';
import { Background } from '@/widgets/background';
import { ChatSupportOpenProvider, ChatSupportWidget } from '@/widgets/chat-support';
import { Footer } from '@/widgets/footer';
import { Header, StickyHeader } from '@/widgets/header';
import { SiteDecorations } from '@/widgets/site-decorations';

import { MobileBottomNav } from '../MobileBottomNav/MobileBottomNav';
import { ScrollToTopButton } from '../ScrollToTopButton/ScrollToTopButton';
import { YandexMetrikaVisitParams } from './YandexMetrikaVisitParams';

interface SiteLayoutProps {
  children: React.ReactNode;
}

/**
 * Признак «внутри layout'а сайта». Страница 404 при переходе без перезагрузки рендерится
 * в его слоте, а при прямой загрузке остаётся одна под корневым layout'ом — ей важно
 * различать эти случаи.
 */
export const InsideSiteLayoutContext = createContext(false);

/** Выбор варианта шапки по публичной конфигурации (настройка супер-админа). */
function PublicSiteHeader() {
  const { headerVariant } = useSitePublicConfig();
  return headerVariant === 'sticky' ? <StickyHeader /> : <Header />;
}

export const SiteLayout: React.FC<SiteLayoutProps> = ({ children }) => {
  const { isDarkTheme } = useTheme();

  return (
    <UserAuthProvider>
      <YandexMetrikaVisitParams />
      <MobileCatalogColumnsSync />
      <CompareProvider>
        <SitePublicConfigProvider>
          <ApprovedOrderGuardProvider>
            <FormProvider>
              <ChatSupportOpenProvider>
                <SiteFeedbackProvider>
                  <div
                    className="App"
                    data-app-theme={isDarkTheme ? 'dark' : 'light'}
                    suppressHydrationWarning
                  >
                    <Background />
                    <PublicSiteHeader />

                    <div className="mainContent">
                      <InsideSiteLayoutContext.Provider value>
                        {children}
                      </InsideSiteLayoutContext.Provider>
                    </div>

                    <Footer />
                    <MobileBottomNav />
                    <ScrollToTopButton />
                    <ChatSupportWidget />
                    {/* На телефоне вход в обратную связь — кнопка в подвале, эта иконка скрыта */}
                    <SitePlatformFeedbackButton />
                    <SiteFeedbackModal />
                    <FormModals />
                    <PWAUpdatePrompt />
                    <SiteDecorations />
                  </div>
                </SiteFeedbackProvider>
              </ChatSupportOpenProvider>
            </FormProvider>
          </ApprovedOrderGuardProvider>
        </SitePublicConfigProvider>
      </CompareProvider>
    </UserAuthProvider>
  );
};
