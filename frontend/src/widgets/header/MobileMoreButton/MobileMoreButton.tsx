'use client';

import { Bars3Icon } from '@heroicons/react/24/outline';

import { useCallback, useId, useRef, useState } from 'react';

import { MobileNavMorePanel, useMobileNavEntries } from '@/widgets/mobile-menu';
import { useMobileNavPopupDismiss } from '@/widgets/mobile-menu';

import headerStyles from '../Header/Header.module.css';
import styles from './MobileMoreButton.module.css';

/**
 * Кнопка-бургер в мобильной шапке — второй вариант мобильного меню (задаётся в админке):
 * открывает список «Прочее» окошком под шапкой. В первом варианте («Прочее» кнопкой
 * в нижней панели) кнопки нет.
 */
export function MobileMoreButton() {
  const { more, variant, isLinkActive } = useMobileNavEntries();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const close = useCallback(() => setOpen(false), []);

  const visible = variant === 'header-burger' && more.length > 0;
  useMobileNavPopupDismiss(open && visible, rootRef, panelRef, close);

  if (!visible) return null;

  return (
    <div ref={rootRef} className={styles.root}>
      <button
        type="button"
        className={`${headerStyles.mobileHeaderIcon} ${headerStyles.mobileHeaderIconBurger} ${open ? styles.triggerOpen : ''}`}
        aria-label={open ? 'Закрыть меню' : 'Открыть меню'}
        aria-expanded={open}
        aria-controls={panelId}
        aria-haspopup="dialog"
        onClick={() => setOpen((prev) => !prev)}
      >
        <Bars3Icon className={headerStyles.mobileHeaderIconSvg} />
      </button>

      {open ? (
        <MobileNavMorePanel
          id={panelId}
          entries={more}
          isLinkActive={isLinkActive}
          className={styles.panel}
          panelRef={panelRef}
          onClose={close}
        />
      ) : null}
    </div>
  );
}
