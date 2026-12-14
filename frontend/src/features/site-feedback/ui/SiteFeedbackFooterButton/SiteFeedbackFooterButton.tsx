'use client';

import React from 'react';

import { PlatformFeedbackSubmitIcon } from '@/shared/ui/icons';

import { useSiteFeedback } from '../../context/SiteFeedbackContext';
import styles from './SiteFeedbackFooterButton.module.css';

/**
 * Вход в обратную связь по сайту — кнопка в подвале, для телефона и планшета: там плавающая
 * иконка (SitePlatformFeedbackButton) отключена, чтобы не перекрывать страницу.
 */
export const SiteFeedbackFooterButton: React.FC = () => {
  const { open } = useSiteFeedback();

  return (
    <button type="button" className={styles.siteFeedbackButton} onClick={open}>
      <PlatformFeedbackSubmitIcon size={22} />
      Обратная связь по сайту
    </button>
  );
};
