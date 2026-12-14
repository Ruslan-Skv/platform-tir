'use client';

import React from 'react';

import { SuccessMessage } from '@/features/forms/ui/SuccessMessage';
import { SubmissionError } from '@/features/forms/ui/shared/SubmissionError';
import { Modal } from '@/shared/ui/Modal';

import { useSiteFeedback } from '../../context/SiteFeedbackContext';
import { SiteFeedbackForm } from '../SiteFeedbackForm';

/** Модалка «Обратная связь по сайту» — в том же виде, что и остальные модалки публичного сайта */
export const SiteFeedbackModal: React.FC = () => {
  const { isOpen, close, submission, submit } = useSiteFeedback();

  return (
    <Modal isOpen={isOpen} onClose={close} title="Обратная связь по сайту" size="md" glass>
      {submission.success ? (
        <SuccessMessage
          title="Сообщение отправлено!"
          message="Спасибо! Мы учтём его при развитии сайта"
          onClose={close}
        />
      ) : (
        <SiteFeedbackForm onSubmit={submit} loading={submission.loading} />
      )}
      {submission.error && <SubmissionError message={submission.error} />}
    </Modal>
  );
};
