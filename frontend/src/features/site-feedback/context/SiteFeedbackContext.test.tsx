/**
 * Обратная связь по сайту: одно состояние модалки на все входы в неё; отправка уходит
 * на сервер с адресом страницы и согласием; по ошибке состояние получает текст ошибки.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import React, { useState } from 'react';

import { createSitePlatformFeedback } from '@/shared/api/site-feedback';

import { SiteFeedbackProvider, useSiteFeedback } from './SiteFeedbackContext';

jest.mock('@/shared/api/site-feedback', () => ({ createSitePlatformFeedback: jest.fn() }));

const createFeedbackMock = createSitePlatformFeedback as jest.Mock;

const MESSAGE = {
  type: 'BUG' as const,
  text: 'Фильтр по цене не сбрасывается',
  senderName: 'Анна',
};

/** Показывает состояние контекста и кнопки, которые его меняют */
const Probe: React.FC = () => {
  const { isOpen, open, close, submission, submit } = useSiteFeedback();
  const [result, setResult] = useState('');
  return (
    <>
      <span>open: {String(isOpen)}</span>
      <span>state: {submission.success ? 'success' : (submission.error ?? 'idle')}</span>
      <span>result: {result}</span>
      <button type="button" onClick={open}>
        open
      </button>
      <button type="button" onClick={close}>
        close
      </button>
      <button
        type="button"
        onClick={() => void submit(MESSAGE).then((sent) => setResult(String(sent)))}
      >
        submit
      </button>
    </>
  );
};

const renderProvider = () =>
  render(
    <SiteFeedbackProvider>
      <Probe />
    </SiteFeedbackProvider>
  );

beforeEach(() => {
  createFeedbackMock.mockReset();
});

describe('SiteFeedbackProvider', () => {
  it('открывается и закрывается; до отправки состояние — idle', () => {
    renderProvider();
    expect(screen.getByText('open: false')).toBeInTheDocument();
    expect(screen.getByText('state: idle')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    expect(screen.getByText('open: true')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'close' }));
    expect(screen.getByText('open: false')).toBeInTheDocument();
  });

  it('отправляет сообщение с адресом страницы и согласием; принято — true и экран успеха', async () => {
    createFeedbackMock.mockResolvedValue({});
    renderProvider();

    fireEvent.click(screen.getByRole('button', { name: 'submit' }));

    await waitFor(() => expect(screen.getByText('result: true')).toBeInTheDocument());
    expect(screen.getByText('state: success')).toBeInTheDocument();
    expect(createFeedbackMock).toHaveBeenCalledWith({
      ...MESSAGE,
      pageUrl: window.location.href,
      consentAccepted: true,
    });
  });

  it('сервер не принял — false и текст ошибки; повторное открытие начинается с чистой формы', async () => {
    createFeedbackMock.mockRejectedValue(new Error('Сервер недоступен'));
    renderProvider();

    fireEvent.click(screen.getByRole('button', { name: 'submit' }));

    await waitFor(() => expect(screen.getByText('result: false')).toBeInTheDocument());
    expect(screen.getByText('state: Сервер недоступен')).toBeInTheDocument();

    // Ошибка прошлой попытки не должна встречать посетителя при следующем открытии
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    expect(screen.getByText('state: idle')).toBeInTheDocument();
  });

  it('ошибка без текста — понятное сообщение', async () => {
    createFeedbackMock.mockRejectedValue('something broke');
    renderProvider();

    fireEvent.click(screen.getByRole('button', { name: 'submit' }));

    await waitFor(() =>
      expect(screen.getByText('state: Не удалось отправить сообщение')).toBeInTheDocument()
    );
  });

  it('без провайдера хук не работает: вход в обратную связь обязан им обёртываться', () => {
    // Сообщение об ошибке React печатает в консоль — в тесте оно не нужно
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Probe />)).toThrow(
      'useSiteFeedback must be used within SiteFeedbackProvider'
    );
    consoleError.mockRestore();
  });
});
