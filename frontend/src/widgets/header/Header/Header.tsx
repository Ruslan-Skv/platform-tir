'use client';

import React, { Suspense, useEffect, useState } from 'react';

import { useSitePublicConfig } from '@/shared/lib/contexts/SitePublicConfigContext';
import { Logo } from '@/shared/ui/Logo';

import { ActionButtons } from '../ActionButtons';
import { MobileHeader } from '../MobileHeader';
import { Navigation } from '../Navigation';
import { TopBar } from '../TopBar';
import { type CatalogHeaderSearchState, useCatalogHeaderSearch } from '../useCatalogHeaderSearch';
import styles from './Header.module.css';

export interface HeaderProps {
  onNavigationClick?: (sectionName: string) => void;
}

function HeaderChrome({
  onNavigationClick,
  catalogSearch,
}: HeaderProps & { catalogSearch: CatalogHeaderSearchState | null }) {
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const { mobileViewVariant } = useSitePublicConfig();

  useEffect(() => {
    setIsMounted(true);
  }, []);

  return (
    // data-mobile-view — вариант отображения на телефоне: от него зависит фон корня шапки (см. css)
    <header className={styles.header} data-mobile-view={mobileViewVariant}>
      <TopBar catalogSearch={catalogSearch} />

      <div className={styles.mainHeader}>
        <div className={styles.container}>
          <div className={styles.logoSection}>
            <Logo hoverSphere />
            <ActionButtons onMobileMenuOpen={() => setMobileMenuOpen(!mobileMenuOpen)} />
          </div>

          {isMounted && <MobileHeader catalogSearch={catalogSearch} />}
        </div>
      </div>

      <Navigation
        onNavigationClick={onNavigationClick}
        mobileMenuOpen={mobileMenuOpen}
        setMobileMenuOpen={setMobileMenuOpen}
      />
    </header>
  );
}

function HeaderWithSearch(props: HeaderProps) {
  const catalogSearch = useCatalogHeaderSearch();
  return <HeaderChrome {...props} catalogSearch={catalogSearch} />;
}

export const Header: React.FC<HeaderProps> = (props) => (
  <Suspense fallback={<HeaderChrome {...props} catalogSearch={null} />}>
    <HeaderWithSearch {...props} />
  </Suspense>
);
