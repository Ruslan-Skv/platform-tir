/**
 * Заявки из форм сайта: принятая сервером заявка отмечается в Метрике целью этой формы
 * и общей целью «любая заявка»; отклонённая — нет.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import React, { useState } from 'react';

import * as formsApi from '@/shared/api/forms';
import { startYandexMetrika } from '@/shared/lib/yandex-metrika';

import type {
  CallbackFormData,
  DirectorMessageFormData,
  MeasurementFormData,
  QuoteFormData,
} from '../types/forms';
import { FormProvider, useFormContext } from './FormContext';

jest.mock('@/shared/api/forms', () => ({
  submitCallbackForm: jest.fn(),
  submitDirectorMessageForm: jest.fn(),
  submitMeasurementForm: jest.fn(),
  submitQuoteForm: jest.fn(),
}));

const COUNTER_ID = 12345;

const MEASUREMENT: MeasurementFormData = {
  address: 'Мурманск, ул. Ленина, 1',
} as MeasurementFormData;
const CALLBACK: CallbackFormData = {} as CallbackFormData;
const DIRECTOR: DirectorMessageFormData = {} as DirectorMessageFormData;
const QUOTE: QuoteFormData = { selectedOptions: ['Натяжные потолки'] } as QuoteFormData;

/** Кнопки отправляют каждую из форм и показывают, принята ли заявка */
const Probe: React.FC = () => {
  const forms = useFormContext();
  const [result, setResult] = useState('');
  const run = (label: string, submit: () => Promise<boolean>) => {
    void submit().then((sent) => setResult(`${label}: ${sent}`));
  };

  return (
    <>
      <span>result: {result}</span>
      <button
        type="button"
        onClick={() => run('measurement', () => forms.handleMeasurementSubmit(MEASUREMENT))}
      >
        measurement
      </button>
      <button
        type="button"
        onClick={() => run('callback', () => forms.handleCallbackSubmit(CALLBACK))}
      >
        callback
      </button>
      <button type="button" onClick={() => run('quote', () => forms.handleQuoteSubmit(QUOTE))}>
        quote
      </button>
      <button
        type="button"
        onClick={() => run('director', () => forms.handleDirectorMessageSubmit(DIRECTOR))}
      >
        director
      </button>
    </>
  );
};

/** Цели, отправленные в очередь счётчика */
function sentGoals(): string[] {
  return (window.ym?.a ?? [])
    .filter((call) => call[1] === 'reachGoal')
    .map((call) => String(call[2]));
}

beforeEach(() => {
  jest.mocked(formsApi.submitMeasurementForm).mockReset();
  jest.mocked(formsApi.submitCallbackForm).mockReset();
  jest.mocked(formsApi.submitQuoteForm).mockReset();
  jest.mocked(formsApi.submitDirectorMessageForm).mockReset();
  delete window.ym;
  startYandexMetrika(COUNTER_ID);
});

describe('FormProvider — цели Метрики', () => {
  it('каждая принятая заявка — цель своей формы и общая цель «любая заявка»', async () => {
    jest.mocked(formsApi.submitMeasurementForm).mockResolvedValue();
    jest.mocked(formsApi.submitCallbackForm).mockResolvedValue();
    jest.mocked(formsApi.submitQuoteForm).mockResolvedValue();
    jest.mocked(formsApi.submitDirectorMessageForm).mockResolvedValue();
    render(
      <FormProvider>
        <Probe />
      </FormProvider>
    );

    for (const form of ['measurement', 'callback', 'quote', 'director']) {
      fireEvent.click(screen.getByRole('button', { name: form }));
      await waitFor(() => expect(screen.getByText(`result: ${form}: true`)).toBeInTheDocument());
    }

    expect(sentGoals()).toEqual([
      'measurement_form_sent',
      'lead_form_sent',
      'callback_form_sent',
      'lead_form_sent',
      'quote_form_sent',
      'lead_form_sent',
      'director_message_sent',
      'lead_form_sent',
    ]);
  });

  it('заявка, отклонённая сервером, целью не считается', async () => {
    jest.mocked(formsApi.submitCallbackForm).mockRejectedValue(new Error('Сервер недоступен'));
    render(
      <FormProvider>
        <Probe />
      </FormProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'callback' }));

    await waitFor(() => expect(screen.getByText('result: callback: false')).toBeInTheDocument());
    expect(sentGoals()).toEqual([]);
  });
});
