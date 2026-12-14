import { CheckBadgeIcon } from '@heroicons/react/24/outline';

import React from 'react';

import styles from './FormPerks.module.css';

export interface FormPerksProps {
  /** Что уже входит в заявку — короткими пунктами («Бесплатный выезд и замер») */
  items: readonly React.ReactNode[];
}

/** Строка с зелёными галочками над полями — как пункты в шапке разделов сайта. */
export const FormPerks: React.FC<FormPerksProps> = ({ items }) => (
  <ul className={styles.perks}>
    {items.map((item, index) => (
      <li key={typeof item === 'string' ? item : index}>
        <CheckBadgeIcon className={styles.icon} aria-hidden="true" />
        {item}
      </li>
    ))}
  </ul>
);
