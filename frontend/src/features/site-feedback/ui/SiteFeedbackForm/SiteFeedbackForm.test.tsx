/**
 * «Обратная связь по сайту»: обязательны имя и сообщение; необязательные контакты проверяются,
 * только когда заполнены; попытка отправить незаполненное показывает подсказки; незаполненное
 * сообщение переживает закрытие модалки; авторизованному посетителю имя и почту подставляем.
 * Заглушки стилей, кнопки и поля согласия — формы публичного сайта (features/forms).
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  mockButton,
  mockCssProxy,
  mockSiteConsentField,
} from '@/features/forms/ui/__tests__/form-test-mocks';

import { SiteFeedbackForm } from './SiteFeedbackForm';

jest.mock('@/features/forms/ui/shared/ChoiceChips/ChoiceChips.module.css', () => mockCssProxy());
jest.mock('@/features/forms/ui/shared/FormField/FormField.module.css', () => mockCssProxy());
jest.mock('@/features/forms/ui/shared/FormSelect/FormSelect.module.css', () => mockCssProxy());
jest.mock('@/features/forms/ui/shared/FormFooter/FormFooter.module.css', () => mockCssProxy());
jest.mock('@/features/forms/ui/shared/FormPerks/FormPerks.module.css', () => mockCssProxy());
jest.mock('@/features/forms/ui/shared/FormLayout/FormLayout.module.css', () => mockCssProxy());
jest.mock('@/features/forms/ui/shared/SubmissionError/SubmissionError.module.css', () =>
  mockCssProxy()
);
jest.mock('./SiteFeedbackForm.module.css', () => mockCssProxy());
jest.mock('@/shared/ui/Button', () => ({ Button: mockButton }));
jest.mock('@/features/site-consent', () => ({ SiteConsentField: mockSiteConsentField }));

/** Авторизованный посетитель (null — анонимный); тест задаёт перед отрисовкой формы */
let mockUser: { firstName: string | null; lastName: string | null; email: string } | null = null;
jest.mock('@/features/auth/context/UserAuthContext', () => ({
  useUserAuth: () => ({ user: mockUser }),
}));

const DRAFT_KEY = 'form-draft:site-feedback';

// Незаполненное сообщение остаётся в хранилище вкладки — чтобы черновик одного теста не попадал в другой
beforeEach(() => {
  sessionStorage.clear();
  mockUser = null;
});

const renderForm = async (sent = true) => {
  const onSubmit = jest.fn().mockResolvedValue(sent);
  const view = render(<SiteFeedbackForm onSubmit={onSubmit} />);
  await settle();
  return { onSubmit, view };
};

/** Эффекты формы (подстановка имени, запись черновика) — дождаться их внутри act */
function settle() {
  return act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      })
  );
}

const nameInput = () => screen.getByRole('textbox', { name: 'Имя' });
const emailInput = () => screen.getByRole('textbox', { name: 'Email' });
const phoneInput = () => screen.getByRole('textbox', { name: 'Телефон' });
const textInput = () => screen.getByRole('textbox', { name: /Сообщение/ });
const checkbox = () => screen.getByRole('checkbox');
const submitButton = () => screen.getByRole('button', { name: 'Отправить' });
const form = () => submitButton().closest('form')!;
const suggestionRadio = () => screen.getByRole('radio', { name: 'Предложение по улучшению' });
const bugRadio = () => screen.getByRole('radio', { name: 'Сообщение об ошибке' });

const TEXT = 'На странице каталога фильтр по цене не сбрасывается, если обновить страницу';

const fillRequired = () => {
  fireEvent.change(nameInput(), { target: { value: 'Анна' } });
  fireEvent.change(textInput(), { target: { value: TEXT } });
};

describe('SiteFeedbackForm', () => {
  it('поля: имя и сообщение обязательные, контакты — нет; тип — пилюлями; без кнопки «Отмена»', async () => {
    await renderForm();

    expect(nameInput()).toHaveAttribute('required');
    expect(textInput()).toHaveAttribute('required');
    expect(textInput()).toHaveAttribute('maxlength', '4000');
    expect(emailInput()).not.toHaveAttribute('required');
    expect(phoneInput()).not.toHaveAttribute('required');
    expect(suggestionRadio()).toBeChecked();
    expect(bugRadio()).not.toBeChecked();
    expect(screen.queryByRole('button', { name: 'Отмена' })).not.toBeInTheDocument();
    expect(screen.getByText('0 / 4000')).toBeInTheDocument();
    expect(submitButton()).toHaveAttribute('aria-disabled', 'true');
  });

  it('попытка отправить пустое: подсказки под именем и сообщением, курсор — в имя', async () => {
    const { onSubmit } = await renderForm();

    fireEvent.click(submitButton());

    expect(onSubmit).not.toHaveBeenCalled();
    expect(nameInput()).toHaveAccessibleDescription('Укажите имя');
    expect(textInput()).toHaveAccessibleDescription('Напишите сообщение');
    // Пустые необязательные контакты — не ошибка
    expect(emailInput()).not.toHaveAttribute('aria-invalid');
    expect(phoneInput()).not.toHaveAttribute('aria-invalid');
    expect(nameInput()).toHaveFocus();
    expect(screen.getByRole('alert')).toHaveTextContent('без него мы не сможем принять сообщение');
    expect(checkbox().closest('label')).toHaveClass('consentAttention');
  });

  it('необязательные контакты с опечаткой — подсказка и курсор в первом из них', async () => {
    const { onSubmit } = await renderForm();
    fillRequired();
    fireEvent.change(emailInput(), { target: { value: 'anna@example' } });
    fireEvent.change(phoneInput(), { target: { value: '+7 (921) 555-12-' } });
    fireEvent.click(checkbox());

    fireEvent.click(submitButton());

    expect(onSubmit).not.toHaveBeenCalled();
    expect(emailInput()).toHaveAccessibleDescription('Похоже, в адресе опечатка — проверьте email');
    expect(phoneInput()).toHaveAccessibleDescription('Номер введён не полностью');
    expect(emailInput()).toHaveFocus();
  });

  it('тип сообщения меняет подсказку и уходит в заявку; пустые контакты — не уходят', async () => {
    const { onSubmit } = await renderForm();
    const user = userEvent.setup();
    expect(textInput()).toHaveAttribute('placeholder', 'Что, по-вашему, стоит улучшить на сайте…');

    await user.click(bugRadio());
    expect(textInput()).toHaveAttribute('placeholder', 'Что случилось и на какой странице…');

    fillRequired();
    expect(screen.getByText(`${TEXT.length} / 4000`)).toBeInTheDocument();
    fireEvent.click(checkbox());
    expect(submitButton()).not.toHaveAttribute('aria-disabled');

    fireEvent.submit(form());

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      type: 'BUG',
      text: TEXT,
      senderName: 'Анна',
      senderEmail: undefined,
      senderPhone: undefined,
    });
  });

  it('заполненные контакты уходят в заявку без пробелов по краям', async () => {
    const { onSubmit } = await renderForm();
    fillRequired();
    fireEvent.change(emailInput(), { target: { value: '  anna@example.com ' } });
    fireEvent.change(phoneInput(), { target: { value: ' +7 (921) 555-12-34 ' } });
    fireEvent.click(checkbox());

    fireEvent.submit(form());

    expect(onSubmit).toHaveBeenCalledWith({
      type: 'SUGGESTION',
      text: TEXT,
      senderName: 'Анна',
      senderEmail: 'anna@example.com',
      senderPhone: '+7 (921) 555-12-34',
    });
  });

  it('незаполненное сообщение переживает закрытие модалки; согласие — нет', async () => {
    const { view } = await renderForm();
    const user = userEvent.setup();

    await user.click(bugRadio());
    fillRequired();
    fireEvent.change(phoneInput(), { target: { value: '+7 (921) 555-12-34' } });
    fireEvent.click(checkbox());

    view.unmount();
    await renderForm();

    expect(bugRadio()).toBeChecked();
    expect(nameInput()).toHaveValue('Анна');
    expect(phoneInput()).toHaveValue('+7 (921) 555-12-34');
    expect(textInput()).toHaveValue(TEXT);
    expect(checkbox()).not.toBeChecked();
    expect(submitButton()).toHaveAttribute('aria-disabled', 'true');
  });

  it('испорченный черновик не ломает форму: тип сбрасывается в предложение', async () => {
    sessionStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({ type: 'UNKNOWN', senderName: 'Анна', text: TEXT })
    );

    await renderForm();

    expect(suggestionRadio()).toBeChecked();
    expect(nameInput()).toHaveValue('Анна');
  });

  it('после успешной отправки черновик очищается — следующее сообщение начинается с пустой формы', async () => {
    const { view, onSubmit } = await renderForm(true);
    fillRequired();
    fireEvent.click(checkbox());

    fireEvent.submit(form());

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull());

    view.unmount();
    await renderForm();
    expect(nameInput()).toHaveValue('');
    expect(textInput()).toHaveValue('');
  });

  it('сервер не принял сообщение — введённое остаётся в черновике', async () => {
    const { view, onSubmit } = await renderForm(false);
    fillRequired();
    fireEvent.click(checkbox());

    fireEvent.submit(form());

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    await settle();
    expect(JSON.parse(sessionStorage.getItem(DRAFT_KEY)!)).toMatchObject({
      senderName: 'Анна',
      text: TEXT,
    });

    view.unmount();
    await renderForm();
    expect(textInput()).toHaveValue(TEXT);
  });

  it('авторизованному посетителю имя и почту подставляем из профиля', async () => {
    mockUser = { firstName: 'Анна', lastName: 'Петрова', email: 'anna@example.com' };

    await renderForm();

    expect(nameInput()).toHaveValue('Анна Петрова');
    expect(emailInput()).toHaveValue('anna@example.com');
  });
});
