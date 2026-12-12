import { LinkIcon } from '@heroicons/react/24/outline';

import type React from 'react';

import { renderMobileNavIcon, renderMobileNavSystemIcon } from '@/shared/lib/navigationIcon';

/** Кнопка-ссылка (переходит по адресу). */
export type LinkEntry = {
  kind: 'link';
  key: string;
  href: string;
  label: string;
  /** Ключ иконки либо URL картинки; null — иконка по умолчанию (только для ссылок на разделы). */
  icon: string | null;
  /** Код служебной кнопки (иконка и счётчик — по нему); null для ссылок на разделы меню. */
  systemCode: string | null;
  /** Счётчик на иконке (корзина, сравнение, избранное); 0 — не показывать. */
  count: number;
};

/** Кнопка-действие: открывает форму или чат, адрес страницы не меняет. */
export type ActionEntry = {
  kind: 'action';
  key: string;
  label: string;
  icon: string | null;
  systemCode: string | null;
  onSelect: () => void;
};

export type NavEntry = LinkEntry | ActionEntry;

/** Иконка кнопки: по коду — для служебных, по ключу или адресу — для ссылок на разделы. */
export function renderNavEntryIcon(entry: NavEntry, className: string): React.ReactNode {
  if (entry.systemCode) return renderMobileNavSystemIcon(entry.systemCode, className);
  return renderMobileNavIcon(entry.icon, className, LinkIcon);
}
