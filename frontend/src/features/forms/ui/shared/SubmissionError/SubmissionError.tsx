import { ExclamationCircleIcon } from '@heroicons/react/24/outline';

import React from 'react';

import styles from './SubmissionError.module.css';

/** Сообщение сервера об ошибке отправки — под формой модалки публичного сайта */
export const SubmissionError: React.FC<{ message: string }> = ({ message }) => (
  <div className={styles.error} role="alert">
    <ExclamationCircleIcon className={styles.errorIcon} aria-hidden="true" />
    <span>{message}</span>
  </div>
);
