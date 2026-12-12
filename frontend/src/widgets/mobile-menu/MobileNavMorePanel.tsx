'use client';

import React from 'react';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import styles from './MobileNavMorePanel.module.css';
import { type NavEntry, renderNavEntryIcon } from './navEntry';

export interface MobileNavMorePanelProps {
  id: string;
  entries: NavEntry[];
  /** Активна ли кнопка-ссылка (подсветка текущего раздела). */
  isLinkActive: (href: string) => boolean;
  /** Позиция окошка задаёт потребитель: над нижней панелью или под шапкой. */
  className?: string;
  panelRef?: React.Ref<HTMLDivElement>;
  /** Окошко закрывается после перехода или действия — этим займётся потребитель. */
  onClose: () => void;
}

/** Окошко «Прочее» мобильного меню: список кнопок со значками — ссылок и действий. */
export function MobileNavMorePanel({
  id,
  entries,
  isLinkActive,
  className,
  panelRef,
  onClose,
}: MobileNavMorePanelProps) {
  const router = useRouter();

  /** Avoid sync unmount of Link on click — that can abort App Router soft-nav until reload. */
  const onLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) {
      onClose();
      return;
    }
    e.preventDefault();
    router.push(href);
    onClose();
  };

  return (
    <div
      id={id}
      ref={panelRef}
      className={className ? `${styles.panel} ${className}` : styles.panel}
      role="dialog"
      aria-label="Дополнительные разделы"
    >
      <ul className={styles.list}>
        {entries.map((entry) => {
          if (entry.kind === 'action') {
            return (
              <li key={entry.key}>
                <button
                  type="button"
                  className={styles.link}
                  onClick={() => {
                    entry.onSelect();
                    onClose();
                  }}
                >
                  {renderNavEntryIcon(entry, styles.icon)}
                  <span>{entry.label}</span>
                </button>
              </li>
            );
          }
          const isActive = isLinkActive(entry.href);
          return (
            <li key={entry.key}>
              <Link
                href={entry.href}
                className={`${styles.link} ${isActive ? styles.linkActive : ''}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={(e) => onLinkClick(e, entry.href)}
              >
                {renderNavEntryIcon(entry, styles.icon)}
                <span>{entry.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
