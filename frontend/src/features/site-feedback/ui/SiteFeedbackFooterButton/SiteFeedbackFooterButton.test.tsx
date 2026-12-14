/**
 * Кнопка обратной связи в подвале (телефон и планшет): открывает то же окно, что и плавающая
 * иконка на десктопе; видимый текст — доступное имя (иконка скрыта от скринридера).
 */
import { fireEvent, render, screen } from '@testing-library/react';

import React from 'react';

import { mockCssProxy } from '@/features/forms/ui/__tests__/form-test-mocks';

import { SiteFeedbackProvider, useSiteFeedback } from '../../context/SiteFeedbackContext';
import { SiteFeedbackFooterButton } from './SiteFeedbackFooterButton';

jest.mock('@/shared/ui/icons', () => ({ PlatformFeedbackSubmitIcon: () => <img alt="" /> }));
jest.mock('./SiteFeedbackFooterButton.module.css', () => mockCssProxy());

/** Показывает, открыта ли модалка обратной связи */
const Probe: React.FC = () => {
  const { isOpen } = useSiteFeedback();
  return <span>open: {String(isOpen)}</span>;
};

const renderButton = () =>
  render(
    <SiteFeedbackProvider>
      <SiteFeedbackFooterButton />
      <Probe />
    </SiteFeedbackProvider>
  );

describe('SiteFeedbackFooterButton', () => {
  it('открывает модалку обратной связи по клику', () => {
    renderButton();
    expect(screen.getByText('open: false')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Обратная связь по сайту' }));

    expect(screen.getByText('open: true')).toBeInTheDocument();
  });
});
