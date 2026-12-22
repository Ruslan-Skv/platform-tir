'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';

import { useSitePublicConfig } from '@/shared/lib/contexts/SitePublicConfigContext';
import { Logo } from '@/shared/ui/Logo';

import { ActionButtons } from '../ActionButtons';
import { CatalogSearchField } from '../CatalogSearchField';
import { HeaderLocation } from '../HeaderLocation';
import { MobileHeader } from '../MobileHeader';
import { Navigation } from '../Navigation';
import { TopBar } from '../TopBar';
import { type CatalogHeaderSearchState, useCatalogHeaderSearch } from '../useCatalogHeaderSearch';
import { useHeaderScrolled } from '../useHeaderScrolled';
import { PillUtilityIcons } from './PillUtilityIcons';
import styles from './StickyHeader.module.css';

/** Порог прокрутки (px), после которого шапка трансформируется в компактную. */
const SCROLL_THRESHOLD = 100;

/**
 * Зона нечувствительности (px) вокруг порога прокрутки. Переключение режима
 * само меняет высоту шапки (TopBar сворачивается, паддинги ужимаются), из-за
 * чего scrollY сдвигается сам по себе (scroll anchoring / подрезка прокрутки на
 * коротких страницах) и у жёсткого порога шапка «мигала», самопроизвольно
 * переключаясь туда-сюда. Поэтому компактный режим включается выше порога,
 * а выключается только заметно ниже него — шире, чем сдвиг раскладки.
 */
const SCROLL_HYSTERESIS = 60;

/**
 * Поиск в пилюле: компактное поле (как в TopBar), прижатое к правому краю ряда —
 * вплотную к телефону. По клику (фокусу) разворачивается до нормальной ширины
 * и сворачивается при потере фокуса или по Escape (первый Escape при открытых
 * подсказках закрывает их — это делает сам поиск).
 */
function PillSearch({ catalogSearch }: { catalogSearch: CatalogHeaderSearchState | null }) {
  const [expanded, setExpanded] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  // Сворачиваем, когда фокус ушёл за пределы поиска (клик по подсказке не считается)
  const handleBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setExpanded(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape' && expanded && !catalogSearch?.listOpen) {
      setExpanded(false);
      (rootRef.current?.querySelector('input') as HTMLInputElement | null)?.blur();
    }
  };

  return (
    <div
      ref={rootRef}
      className={expanded ? `${styles.pillSearch} ${styles.pillSearchExpanded}` : styles.pillSearch}
      onBlur={handleBlur}
      onFocus={() => setExpanded(true)}
      onKeyDown={handleKeyDown}
    >
      <CatalogSearchField catalogSearch={catalogSearch} />
    </div>
  );
}

export interface StickyHeaderProps {
  onNavigationClick?: (sectionName: string) => void;
}

function StickyHeaderChrome({
  onNavigationClick,
  catalogSearch,
}: StickyHeaderProps & { catalogSearch: CatalogHeaderSearchState | null }) {
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const scrolled = useHeaderScrolled(SCROLL_THRESHOLD, SCROLL_HYSTERESIS);
  const { mobileViewVariant } = useSitePublicConfig();

  useEffect(() => {
    setIsMounted(true);
  }, []);

  return (
    // data-mobile-view — вариант отображения на телефоне: от него зависит фон корня шапки (см. css)
    <header
      className={scrolled ? `${styles.header} ${styles.scrolled}` : styles.header}
      data-scrolled={scrolled ? 'true' : 'false'}
      data-mobile-view={mobileViewVariant}
    >
      <div className={styles.toolbar}>
        <div className={styles.topBarWrap} aria-hidden={scrolled}>
          {/* Поиск живёт наверху в TopBar, а при прокрутке переезжает в ряд пилюли */}
          <TopBar catalogSearch={catalogSearch} showSearch={!scrolled} collapsed={scrolled} />
        </div>

        <div className={styles.mainHeader}>
          <div className={styles.container}>
            <div className={styles.logoSection}>
              <Logo hoverSphere />
              {/* В компактном режиме (пилюля) поиск переезжает из TopBar сюда:
               * компактное поле у телефона, по клику разворачивается */}
              {scrolled && <PillSearch catalogSearch={catalogSearch} />}
              <ActionButtons
                onMobileMenuOpen={() => setMobileMenuOpen(!mobileMenuOpen)}
                // Локация компании переезжает из верхней панели к номеру телефона —
                // только иконка: текст в ряду пилюли не помещается
                phoneIcon={
                  scrolled ? (
                    <HeaderLocation
                      showLabel={false}
                      placement="header"
                      buttonClassName={styles.pillLocation}
                      iconClassName={styles.pillLocationIcon}
                    />
                  ) : undefined
                }
              />
            </div>

            {isMounted && <MobileHeader catalogSearch={catalogSearch} />}
          </div>
        </div>

        {/* Иконки-утилиты переезжают в пилюлю (вдоль правой границы, по дуге),
         * когда TopBar сворачивается */}
        {scrolled && (
          <div className={styles.pillUtilities}>
            <PillUtilityIcons />
          </div>
        )}

        <Navigation
          onNavigationClick={onNavigationClick}
          mobileMenuOpen={mobileMenuOpen}
          setMobileMenuOpen={setMobileMenuOpen}
          glassNav={scrolled}
        />
      </div>
    </header>
  );
}

function StickyHeaderWithSearch(props: StickyHeaderProps) {
  const catalogSearch = useCatalogHeaderSearch();
  return <StickyHeaderChrome {...props} catalogSearch={catalogSearch} />;
}

export const StickyHeader: React.FC<StickyHeaderProps> = (props) => (
  <Suspense fallback={<StickyHeaderChrome {...props} catalogSearch={null} />}>
    <StickyHeaderWithSearch {...props} />
  </Suspense>
);
