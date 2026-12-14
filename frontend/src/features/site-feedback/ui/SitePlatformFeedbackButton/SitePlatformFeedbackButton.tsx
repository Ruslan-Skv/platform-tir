'use client';

import React from 'react';

import { PlatformFeedbackSubmitIcon } from '@/shared/ui/icons';

import { useSiteFeedback } from '../../context/SiteFeedbackContext';
import styles from './SitePlatformFeedbackButton.module.css';

/**
 * Плавающая иконка обратной связи по сайту — на десктопе. На телефоне и планшете она не
 * «залипает» на экране: там вход в обратную связь — кнопка в подвале (SiteFeedbackFooterButton).
 */
export const SitePlatformFeedbackButton: React.FC = () => {
  const { open } = useSiteFeedback();

  return (
    <button
      type="button"
      className={styles.siteFeedbackFab}
      aria-label="Сообщить об ошибке или предложить улучшение"
      title="Сообщить об ошибке или предложить улучшение сайта"
      onClick={open}
    >
      <PlatformFeedbackSubmitIcon size={24} />
    </button>
  );
};
