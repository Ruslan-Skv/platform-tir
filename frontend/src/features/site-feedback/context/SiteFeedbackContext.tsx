'use client';

import React, { createContext, useCallback, useContext, useState } from 'react';

import {
  type SitePlatformFeedbackType,
  createSitePlatformFeedback,
} from '@/shared/api/site-feedback';
import { YANDEX_METRIKA_GOALS, trackYandexMetrikaGoal } from '@/shared/lib/yandex-metrika';

/** Проверенное сообщение об обратной связи — форма собрала, отправляет провайдер */
export interface SiteFeedbackData {
  type: SitePlatformFeedbackType;
  text: string;
  senderName: string;
  senderEmail?: string;
  senderPhone?: string;
}

export interface SiteFeedbackSubmissionState {
  loading: boolean;
  success: boolean;
  error: string | null;
}

interface SiteFeedbackContextValue {
  /** Модалка «Обратная связь по сайту» открыта */
  isOpen: boolean;
  open: () => void;
  close: () => void;
  submission: SiteFeedbackSubmissionState;
  /** Возвращает, принято ли сообщение: по успеху черновик очищается, по ошибке поля остаются заполненными */
  submit: (data: SiteFeedbackData) => Promise<boolean>;
}

const INITIAL_SUBMISSION: SiteFeedbackSubmissionState = {
  loading: false,
  success: false,
  error: null,
};

const SiteFeedbackContext = createContext<SiteFeedbackContextValue | undefined>(undefined);

/**
 * Обратная связь по сайту: одно окно на все входы в него — плавающую иконку на десктопе
 * и кнопку в подвале на телефоне (SiteLayout монтирует и то и другое, окно — SiteFeedbackModal).
 */
export const SiteFeedbackProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [submission, setSubmission] = useState<SiteFeedbackSubmissionState>(INITIAL_SUBMISSION);

  const submit = useCallback(async (data: SiteFeedbackData): Promise<boolean> => {
    setSubmission({ loading: true, success: false, error: null });
    try {
      await createSitePlatformFeedback({
        ...data,
        // Страница, с которой написали: по ней понятно, о чём речь
        pageUrl: window.location.href,
        consentAccepted: true,
      });
      setSubmission({ loading: false, success: true, error: null });
      trackYandexMetrikaGoal(YANDEX_METRIKA_GOALS.siteFeedbackSent);
      return true;
    } catch (error) {
      setSubmission({
        loading: false,
        success: false,
        error: error instanceof Error ? error.message : 'Не удалось отправить сообщение',
      });
      return false;
    }
  }, []);

  const open = useCallback(() => {
    setSubmission(INITIAL_SUBMISSION);
    setIsOpen(true);
  }, []);

  const close = useCallback(() => {
    setIsOpen(false);
    // Экран «отправлено» не должен сменяться формой, пока окно закрывается
    setTimeout(() => {
      setSubmission(INITIAL_SUBMISSION);
    }, 300);
  }, []);

  const value = React.useMemo(
    () => ({ isOpen, open, close, submission, submit }),
    [isOpen, open, close, submission, submit]
  );

  return <SiteFeedbackContext.Provider value={value}>{children}</SiteFeedbackContext.Provider>;
};

export const useSiteFeedback = (): SiteFeedbackContextValue => {
  const context = useContext(SiteFeedbackContext);
  if (!context) {
    throw new Error('useSiteFeedback must be used within SiteFeedbackProvider');
  }
  return context;
};
