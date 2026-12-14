/**
 * «Письмо директору»: обязательны имя, email, тема и сообщение; попытка отправить
 * незаполненное показывает подсказки; незаконченное письмо переживает закрытие модалки.
 * Заглушки стилей, кнопки и поля согласия — ../__tests__/form-test-mocks.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { mockButton, mockCssProxy, mockSiteConsentField } from '../__tests__/form-test-mocks';
import { DirectorMessageForm } from './DirectorMessageForm';

jest.mock('./DirectorMessageForm.module.css', () => mockCssProxy());
jest.mock('../shared/ChoiceChips/ChoiceChips.module.css', () => mockCssProxy());
jest.mock('../shared/FormField/FormField.module.css', () => mockCssProxy());
jest.mock('../shared/FormSelect/FormSelect.module.css', () => mockCssProxy());
jest.mock('../shared/SubmissionError/SubmissionError.module.css', () => mockCssProxy());
jest.mock('../shared/FormFooter/FormFooter.module.css', () => mockCssProxy());
jest.mock('../shared/FormPerks/FormPerks.module.css', () => mockCssProxy());
jest.mock('../shared/FormLayout/FormLayout.module.css', () => mockCssProxy());
jest.mock('@/shared/ui/Button', () => ({ Button: mockButton }));
jest.mock('@/features/site-consent', () => ({ SiteConsentField: mockSiteConsentField }));

const DRAFT_KEY = 'form-draft:director-message';

beforeEach(() => {
  sessionStorage.clear();
});

const settle = () =>
  act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      })
  );

const renderForm = async (sent = true) => {
  const onSubmit = jest.fn().mockResolvedValue(sent);
  const view = render(<DirectorMessageForm onSubmit={onSubmit} />);
  await settle();
  return { onSubmit, view };
};

const nameInput = () => screen.getByRole('textbox', { name: 'Ваше имя' });
const emailInput = () => screen.getByRole('textbox', { name: 'Email' });
const phoneInput = () => screen.getByRole('textbox', { name: /Телефон/ });
const subjectTrigger = () => screen.getByRole('button', { name: /Тема/ });
const messageInput = () => screen.getByRole('textbox', { name: 'Сообщение' });
const checkbox = () => screen.getByRole('checkbox');
const submitButton = () => screen.getByRole('button', { name: 'Отправить письмо' });
const form = () => submitButton().closest('form')!;

/** Заполнить всё обязательное, кроме согласия */
const fillRequired = async () => {
  const user = userEvent.setup();
  fireEvent.change(nameInput(), { target: { value: 'Анна Петрова' } });
  fireEvent.change(emailInput(), { target: { value: 'anna@example.com' } });
  await user.click(subjectTrigger());
  await user.click(await screen.findByRole('option', { name: 'Жалоба' }));
  await settle();
  fireEvent.change(messageInput(), { target: { value: '  Добрый день!  ' } });
};

describe('DirectorMessageForm', () => {
  it('имя, email, тема и сообщение обязательные, телефон — нет; кнопки «Отмена» нет', async () => {
    await renderForm();

    expect(nameInput()).toHaveAttribute('required');
    expect(emailInput()).toHaveAttribute('required');
    expect(subjectTrigger()).toHaveTextContent('Выберите тему');
    expect(messageInput()).toHaveAttribute('required');
    // Письмо, а не строка комментария: высота четырёх строк с самого начала
    expect(messageInput()).toHaveAttribute('rows', '4');
    expect(phoneInput()).not.toHaveAttribute('required');
    expect(screen.queryByRole('button', { name: 'Отмена' })).not.toBeInTheDocument();
    expect(screen.getByText('Ответ — в течение 24 часов')).toBeInTheDocument();
  });

  it('попытка отправить пустое: своя подсказка у каждого поля, курсор — в имя', async () => {
    const { onSubmit } = await renderForm();

    fireEvent.click(submitButton());

    expect(onSubmit).not.toHaveBeenCalled();
    expect(nameInput()).toHaveAccessibleDescription('Укажите имя');
    expect(emailInput()).toHaveAccessibleDescription('Укажите email');
    expect(subjectTrigger()).toHaveAccessibleDescription('Выберите тему');
    expect(messageInput()).toHaveAccessibleDescription('Напишите сообщение');
    expect(nameInput()).toHaveFocus();
    expect(screen.getByRole('alert')).toHaveTextContent('без него мы не сможем отправить письмо');
  });

  it('email с опечаткой — отдельная подсказка; исправленный — поле готово', async () => {
    const { onSubmit } = await renderForm();

    fireEvent.change(nameInput(), { target: { value: 'Анна' } });
    fireEvent.change(emailInput(), { target: { value: 'anna@example' } });
    fireEvent.click(submitButton());
    expect(emailInput()).toHaveAccessibleDescription('Похоже, в адресе опечатка — проверьте email');
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.change(emailInput(), { target: { value: 'anna@example.com' } });
    expect(
      screen.queryByText('Похоже, в адресе опечатка — проверьте email')
    ).not.toBeInTheDocument();
    expect(emailInput()).not.toHaveAttribute('aria-invalid');
    // Дальше по порядку — тема
    fireEvent.click(submitButton());
    expect(subjectTrigger()).toHaveAccessibleDescription('Выберите тему');
  });

  it('тема уходит ключом, сообщение — без пробелов по краям', async () => {
    const { onSubmit } = await renderForm();
    expect(submitButton()).toHaveAttribute('aria-disabled', 'true');

    await fillRequired();
    fireEvent.change(phoneInput(), { target: { value: '+7 (921) 555-12-34' } });
    expect(submitButton()).toHaveAttribute('aria-disabled', 'true');

    fireEvent.click(checkbox());
    expect(submitButton()).not.toHaveAttribute('aria-disabled');
    fireEvent.submit(form());

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Анна Петрова',
      email: 'anna@example.com',
      phone: '+7 (921) 555-12-34',
      subject: 'complaint',
      message: 'Добрый день!',
    });
  });

  it('незаполненное письмо переживает закрытие модалки; согласие — нет', async () => {
    const { view } = await renderForm();

    await fillRequired();

    view.unmount();
    await renderForm();

    expect(nameInput()).toHaveValue('Анна Петрова');
    expect(emailInput()).toHaveValue('anna@example.com');
    expect(subjectTrigger()).toHaveTextContent('Жалоба');
    expect(messageInput()).toHaveValue('  Добрый день!  ');
    expect(checkbox()).not.toBeChecked();
    expect(submitButton()).toHaveAttribute('aria-disabled', 'true');
  });

  it('после успешной отправки черновик очищается; после ошибки — остаётся', async () => {
    const sent = await renderForm(true);
    await fillRequired();
    fireEvent.click(checkbox());
    fireEvent.submit(form());
    await waitFor(() => expect(sent.onSubmit).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull());
    sent.view.unmount();

    const failed = await renderForm(false);
    await fillRequired();
    fireEvent.click(checkbox());
    fireEvent.submit(form());
    await waitFor(() => expect(failed.onSubmit).toHaveBeenCalledTimes(1));
    await settle();
    expect(JSON.parse(sessionStorage.getItem(DRAFT_KEY)!)).toMatchObject({ subject: 'complaint' });
  });
});
