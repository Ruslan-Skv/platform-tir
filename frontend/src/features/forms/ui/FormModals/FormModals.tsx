'use client';

import { ExclamationCircleIcon } from '@heroicons/react/24/outline';

import React from 'react';

import { Modal } from '@/shared/ui/Modal';

import { useFormContext } from '../../context/FormContext';
import { CallbackForm } from '../CallbackForm';
import { DirectorMessageForm } from '../DirectorMessageForm';
import { MeasurementForm } from '../MeasurementForm';
import { QuoteForm } from '../QuoteForm';
import { SuccessMessage } from '../SuccessMessage';
import styles from './FormModals.module.css';

/** Сообщение сервера об ошибке отправки — под формой */
const SubmissionError: React.FC<{ message: string }> = ({ message }) => (
  <div className={styles.error} role="alert">
    <ExclamationCircleIcon className={styles.errorIcon} aria-hidden="true" />
    <span>{message}</span>
  </div>
);

export const FormModals: React.FC = () => {
  const {
    measurementModal,
    callbackModal,
    directorMessageModal,
    quoteModal,
    formSubmission,
    handleMeasurementSubmit,
    handleCallbackSubmit,
    handleDirectorMessageSubmit,
    handleQuoteSubmit,
    handleCloseMeasurement,
    handleCloseCallback,
    handleCloseDirectorMessage,
    handleCloseQuote,
  } = useFormContext();

  return (
    <>
      {/* Модалка замера */}
      <Modal
        isOpen={measurementModal.isOpen}
        onClose={handleCloseMeasurement}
        title="Запись на бесплатный замер"
        size="md"
        glass
      >
        {formSubmission.success ? (
          <SuccessMessage
            title="Заявка принята!"
            message="Наш специалист свяжется с вами в ближайшее время"
            onClose={handleCloseMeasurement}
          />
        ) : (
          <MeasurementForm onSubmit={handleMeasurementSubmit} loading={formSubmission.loading} />
        )}
        {formSubmission.error && <SubmissionError message={formSubmission.error} />}
      </Modal>

      {/* Модалка обратного звонка */}
      <Modal
        isOpen={callbackModal.isOpen}
        onClose={handleCloseCallback}
        title="Заказ обратного звонка"
        size="md"
        compactOnMobile
      >
        {formSubmission.success ? (
          <SuccessMessage
            title="Заявка принята!"
            message="Мы перезвоним вам в течение 15 минут"
            onClose={handleCloseCallback}
          />
        ) : (
          <CallbackForm
            onSubmit={handleCallbackSubmit}
            onCancel={handleCloseCallback}
            loading={formSubmission.loading}
          />
        )}
        {formSubmission.error && <SubmissionError message={formSubmission.error} />}
      </Modal>

      {/* Модалка письма директору */}
      <Modal
        isOpen={directorMessageModal.isOpen}
        onClose={handleCloseDirectorMessage}
        title="Письмо директору"
        size="lg"
      >
        {formSubmission.success ? (
          <SuccessMessage
            title="Письмо отправлено!"
            message="Директор получит ваше сообщение и ответит в течение 24 часов"
            onClose={handleCloseDirectorMessage}
          />
        ) : (
          <DirectorMessageForm
            onSubmit={handleDirectorMessageSubmit}
            onCancel={handleCloseDirectorMessage}
            loading={formSubmission.loading}
          />
        )}
        {formSubmission.error && <SubmissionError message={formSubmission.error} />}
      </Modal>

      {/* Модалка «Рассчитать стоимость» */}
      <Modal
        isOpen={quoteModal.isOpen}
        onClose={handleCloseQuote}
        title="Рассчитать стоимость"
        size="lg"
      >
        {formSubmission.success ? (
          <SuccessMessage
            title="Заявка принята!"
            message="Менеджер свяжется с вами в ближайшее время и рассчитает стоимость"
            onClose={handleCloseQuote}
          />
        ) : (
          <QuoteForm
            onSubmit={handleQuoteSubmit}
            onCancel={handleCloseQuote}
            loading={formSubmission.loading}
          />
        )}
        {formSubmission.error && <SubmissionError message={formSubmission.error} />}
      </Modal>
    </>
  );
};
