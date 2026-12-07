'use client';

import styles from './PhotoTemplateTabs.module.css';

export type PhotoTemplateTab = 'templates' | 'editor';

const TABS: readonly { id: PhotoTemplateTab; label: string; title: string }[] = [
  {
    id: 'templates',
    label: 'Шаблоны',
    title: 'Библиотека рамок: создать шаблон с нуля или из заготовки, настроить и скачать',
  },
  {
    id: 'editor',
    label: 'Обработка фото',
    title:
      'Обработка самих снимков: кадр, свет и цвет, надписи и логотип, размытие участков — затем скачать или отправить в объект «Наши работы»',
  },
];

export interface PhotoTemplateTabsProps {
  value: PhotoTemplateTab;
  onChange: (tab: PhotoTemplateTab) => void;
}

/** Ярлычки «Шаблоны» / «Обработка фото» вверху раздела. */
export function PhotoTemplateTabs({ value, onChange }: PhotoTemplateTabsProps) {
  return (
    <div className={styles.tabs} role="tablist" aria-label="Части раздела «Шаблоны фото»">
      {TABS.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={tab.id === value}
          className={tab.id === value ? `${styles.tab} ${styles.tabActive}` : styles.tab}
          title={tab.title}
          onClick={() => {
            if (tab.id !== value) onChange(tab.id);
          }}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
