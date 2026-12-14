/**
 * Плавающая иконка обратной связи (десктоп): открывает то же окно, что и кнопка в подвале
 * на телефоне.
 */
import { fireEvent, render, screen } from '@testing-library/react';

import React from 'react';

import { mockCssProxy } from '@/features/forms/ui/__tests__/form-test-mocks';

import { SiteFeedbackProvider, useSiteFeedback } from '../../context/SiteFeedbackContext';
import { SitePlatformFeedbackButton } from './SitePlatformFeedbackButton';

jest.mock('@/shared/ui/icons', () => ({ PlatformFeedbackSubmitIcon: () => <img alt="" /> }));
jest.mock('./SitePlatformFeedbackButton.module.css', () => mockCssProxy());

/** Показывает, открыта ли модалка обратной связи */
const Probe: React.FC = () => {
  const { isOpen } = useSiteFeedback();
  return <span>open: {String(isOpen)}</span>;
};

const renderButton = () =>
  render(
    <SiteFeedbackProvider>
      <SitePlatformFeedbackButton />
      <Probe />
    </SiteFeedbackProvider>
  );

describe('SitePlatformFeedbackButton', () => {
  it('иконка с доступным названием открывает модалку обратной связи по клику', () => {
    renderButton();
    const button = screen.getByRole('button', {
      name: 'Сообщить об ошибке или предложить улучшение',
    });
    expect(button).toHaveAttribute('title', 'Сообщить об ошибке или предложить улучшение сайта');

    fireEvent.click(button);

    expect(screen.getByText('open: true')).toBeInTheDocument();
  });
});
