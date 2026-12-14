/**
 * «Заказ обратного звонка»: обязательны имя, телефон и время звонка; попытка отправить
 * незаполненное показывает подсказки; незаконченная заявка переживает закрытие модалки.
 * Заглушки стилей, кнопки и поля согласия — ../__tests__/form-test-mocks.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { mockButton, mockCssProxy, mockSiteConsentField } from '../__tests__/form-test-mocks';
import { CallbackForm } from './CallbackForm';

jest.mock('../shared/ChoiceChips/ChoiceChips.module.css', () => mockCssProxy());
jest.mock('../shared/FormField/FormField.module.css', () => mockCssProxy());
jest.mock('../shared/FormSelect/FormSelect.module.css', () => mockCssProxy());
jest.mock('../shared/SubmissionError/SubmissionError.module.css', () => mockCssProxy());
jest.mock('../shared/FormFooter/FormFooter.module.css', () => mockCssProxy());
jest.mock('../shared/FormPerks/FormPerks.module.css', () => mockCssProxy());
jest.mock('../shared/FormLayout/FormLayout.module.css', () => mockCssProxy());
jest.mock('@/shared/ui/Button', () => ({ Button: mockButton }));
jest.mock('@/features/site-consent', () => ({ SiteConsentField: mockSiteConsentField }));

const DRAFT_KEY = 'form-draft:callback';

// Незаполненная заявка остаётся в хранилище вкладки — чтобы черновик одного теста не попадал в другой
beforeEach(() => {
  sessionStorage.clear();
});

/** Headless UI доделывает закрытие списка в отложенных задачах — дождаться их внутри act */
const settle = () =>
  act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      })
  );

/** sent — принята ли заявка (как в контексте форм: true после успешного запроса) */
const renderForm = async (sent = true) => {
  const onSubmit = jest.fn().mockResolvedValue(sent);
  const view = render(<CallbackForm onSubmit={onSubmit} />);
  await settle();
  return { onSubmit, view };
};

const nameInput = () => screen.getByRole('textbox', { name: 'Имя' });
const phoneInput = () => screen.getByRole('textbox', { name: 'Телефон' });
const commentInput = () => screen.getByRole('textbox', { name: 'Комментарий' });
const timeTrigger = () => screen.getByRole('button', { name: /Время звонка/ });
const checkbox = () => screen.getByRole('checkbox');
const submitButton = () => screen.getByRole('button', { name: 'Заказать звонок' });
const form = () => submitButton().closest('form')!;

const fillRequired = async () => {
  const user = userEvent.setup();
  fireEvent.change(nameInput(), { target: { value: 'Анна' } });
  fireEvent.change(phoneInput(), { target: { value: '+7 (921) 555-12-34' } });
  await user.click(timeTrigger());
  await user.click(await screen.findByRole('option', { name: 'Утром (09:00-12:00)' }));
  await settle();
};

describe('CallbackForm', () => {
  it('поля: имя, телефон и время звонка обязательные; без почты и кнопки «Отмена»', async () => {
    await renderForm();

    expect(nameInput()).toHaveAttribute('required');
    expect(phoneInput()).toHaveAttribute('required');
    expect(timeTrigger()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('textbox', { name: /Email/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Отмена' })).not.toBeInTheDocument();
    expect(screen.getByText('Перезвоним в течение 15 минут в выбранное время')).toBeInTheDocument();
  });

  it('попытка отправить пустое: подсказки под полями, курсор — в имя', async () => {
    const { onSubmit } = await renderForm();

    fireEvent.click(submitButton());

    expect(onSubmit).not.toHaveBeenCalled();
    expect(nameInput()).toHaveAccessibleDescription('Укажите имя');
    expect(phoneInput()).toHaveAccessibleDescription('Укажите номер телефона');
    expect(timeTrigger()).toHaveAccessibleDescription('Выберите время звонка');
    expect(timeTrigger()).toHaveAttribute('aria-invalid', 'true');
    expect(nameInput()).toHaveFocus();
    expect(screen.getByRole('alert')).toHaveTextContent('Подтвердите согласие');
    expect(checkbox().closest('label')).toHaveClass('consentAttention');
  });

  it('время звонка выбирается из списка и уходит в заявку как есть', async () => {
    const { onSubmit } = await renderForm();
    expect(submitButton()).toHaveAttribute('aria-disabled', 'true');

    await fillRequired();
    fireEvent.change(commentInput(), { target: { value: '  Про кухню  ' } });
    expect(submitButton()).toHaveAttribute('aria-disabled', 'true');

    fireEvent.click(checkbox());
    expect(submitButton()).not.toHaveAttribute('aria-disabled');

    fireEvent.submit(form());

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Анна',
      phone: '+7 (921) 555-12-34',
      email: '',
      preferredTime: 'Утром (09:00-12:00)',
      comment: 'Про кухню',
    });
  });

  it('незаполненная заявка переживает закрытие модалки; согласие — нет', async () => {
    const { view } = await renderForm();

    await fillRequired();
    fireEvent.change(commentInput(), { target: { value: 'Перезвоните после обеда' } });

    view.unmount();
    await renderForm();

    expect(nameInput()).toHaveValue('Анна');
    expect(phoneInput()).toHaveValue('+7 (921) 555-12-34');
    expect(timeTrigger()).toHaveTextContent('Утром (09:00-12:00)');
    expect(commentInput()).toHaveValue('Перезвоните после обеда');
    expect(checkbox()).not.toBeChecked();
    expect(submitButton()).toHaveAttribute('aria-disabled', 'true');
  });

  it('после успешной отправки черновик очищается — следующая заявка начинается с пустой формы', async () => {
    const { view, onSubmit } = await renderForm(true);

    await fillRequired();
    fireEvent.click(checkbox());
    fireEvent.submit(form());

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull());

    view.unmount();
    await renderForm();
    expect(nameInput()).toHaveValue('');
  });

  it('сервер не принял заявку — введённое остаётся в черновике', async () => {
    const { view, onSubmit } = await renderForm(false);

    await fillRequired();
    fireEvent.click(checkbox());
    fireEvent.submit(form());

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    await settle();
    expect(JSON.parse(sessionStorage.getItem(DRAFT_KEY)!)).toMatchObject({
      name: 'Анна',
      preferredTime: 'Утром (09:00-12:00)',
    });

    view.unmount();
    await renderForm();
    expect(nameInput()).toHaveValue('Анна');
  });
});
