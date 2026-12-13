'use client';

import { EllipsisHorizontalIcon } from '@heroicons/react/24/outline';

import { useCallback, useId, useRef, useState } from 'react';

import Link from 'next/link';

import {
  MOBILE_PILL_SCROLL_HYSTERESIS,
  MOBILE_PILL_SCROLL_THRESHOLD,
} from '@/shared/constants/mobile-nav';
import { useSitePublicConfig } from '@/shared/lib/contexts/SitePublicConfigContext';
import { useHeaderScrolled } from '@/widgets/header/useHeaderScrolled';
import {
  MobileNavMorePanel,
  renderNavEntryIcon,
  useMobileNavEntries,
  useMobileNavPopupDismiss,
} from '@/widgets/mobile-menu';
import { MobileGarland } from '@/widgets/site-decorations';

import styles from './MobileBottomNav.module.css';

export function MobileBottomNav() {
  const { bottom: bottomEntries, more: moreEntries, variant, isLinkActive } = useMobileNavEntries();
  const { mobileViewVariant } = useSitePublicConfig();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreBtnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const closeMore = useCallback(() => setMoreOpen(false), []);

  // Во втором варианте меню «Прочее» открывает бургер в шапке — кнопки в панели нет
  const showMoreTrigger = variant === 'bottom-more' && moreEntries.length > 0;

  // Второй вариант отображения («пилюля»): при прокрутке меню отлипает от краёв экрана и
  // превращается в плавающую «стеклянную» пилюлю — вместе с шапкой, на том же пороге
  const scrolled = useHeaderScrolled(MOBILE_PILL_SCROLL_THRESHOLD, MOBILE_PILL_SCROLL_HYSTERESIS);
  const floating = mobileViewVariant === 'floating' && scrolled;

  useMobileNavPopupDismiss(moreOpen && showMoreTrigger, moreBtnRef, panelRef, closeMore);

  const isMoreRouteActive = moreEntries.some(
    (entry) => entry.kind === 'link' && isLinkActive(entry.href)
  );

  return (
    <nav
      className={floating ? `${styles.bottomNav} ${styles.bottomNavPill}` : styles.bottomNav}
      aria-label="Мобильная навигация"
    >
      {moreOpen && showMoreTrigger ? (
        <button
          type="button"
          className={styles.moreBackdrop}
          aria-label="Закрыть меню"
          onClick={closeMore}
        />
      ) : null}

      {moreOpen && showMoreTrigger ? (
        <MobileNavMorePanel
          id={panelId}
          entries={moreEntries}
          isLinkActive={isLinkActive}
          className={styles.morePanelPosition}
          panelRef={panelRef}
          onClose={closeMore}
        />
      ) : null}

      <div className={styles.barRow}>
        <ul className={styles.list}>
          {bottomEntries.map((entry) => {
            const isActive = entry.kind === 'link' && isLinkActive(entry.href);
            const className = `${styles.link} ${isActive ? styles.linkActive : ''}`;
            const showCount = entry.kind === 'link' && entry.count > 0;
            return (
              <li key={entry.key} className={styles.item}>
                {entry.kind === 'link' ? (
                  <Link
                    href={entry.href}
                    className={className}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    <span className={styles.iconWrap}>
                      {renderNavEntryIcon(entry, styles.icon)}
                      {showCount ? (
                        <span className={styles.badge}>
                          {entry.count > 99 ? '99+' : entry.count}
                        </span>
                      ) : null}
                    </span>
                    <span className={styles.label}>{entry.label}</span>
                  </Link>
                ) : (
                  <button type="button" className={className} onClick={entry.onSelect}>
                    <span className={styles.iconWrap}>
                      {renderNavEntryIcon(entry, styles.icon)}
                    </span>
                    <span className={styles.label}>{entry.label}</span>
                  </button>
                )}
              </li>
            );
          })}
        </ul>

        {showMoreTrigger ? (
          <div className={styles.moreSlot}>
            <button
              ref={moreBtnRef}
              type="button"
              className={`${styles.moreTrigger} ${isMoreRouteActive && !moreOpen ? styles.linkActive : ''} ${moreOpen ? styles.moreTriggerOpen : ''}`}
              aria-expanded={moreOpen}
              aria-controls={panelId}
              aria-haspopup="dialog"
              onClick={() => setMoreOpen((o) => !o)}
            >
              <span className={styles.iconWrap}>
                <EllipsisHorizontalIcon className={styles.icon} />
              </span>
              <span className={styles.label}>Прочее</span>
            </button>
          </div>
        ) : null}
      </div>

      {/* Украшение: новогодняя ветка над меню, в правом нижнем углу экрана */}
      <MobileGarland />
    </nav>
  );
}
