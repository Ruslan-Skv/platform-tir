/**
 * «Рассчитать стоимость» — два шага: выбор позиций плитками, затем контакты. Попытка
 * пойти дальше или отправить незаполненное показывает подсказки; выбор и контакты
 * переживают закрытие модалки. Заглушки — ../__tests__/form-test-mocks.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { getQuoteFormOptions } from '@/shared/api/forms';

import { mockButton, mockCssProxy, mockSiteConsentField } from '../__tests__/form-test-mocks';
import { QuoteForm } from './QuoteForm';

jest.mock('./QuoteForm.module.css', () => mockCssProxy());
jest.mock('../shared/ChoiceChips/ChoiceChips.module.css', () => mockCssProxy());
jest.mock('../shared/FormSelect/FormSelect.module.css', () => mockCssProxy());
jest.mock('../shared/SubmissionError/SubmissionError.module.css', () => mockCssProxy());
jest.mock('../shared/FormField/FormField.module.css', () => mockCssProxy());
jest.mock('../shared/FormFooter/FormFooter.module.css', () => mockCssProxy());
jest.mock('../shared/FormPerks/FormPerks.module.css', () => mockCssProxy());
jest.mock('../shared/FormLayout/FormLayout.module.css', () => mockCssProxy());
jest.mock('@/shared/ui/Button', () => ({ Button: mockButton }));
jest.mock('@/features/site-consent', () => ({ SiteConsentField: mockSiteConsentField }));
jest.mock('@/shared/api/forms', () => ({
  getQuoteFormOptions: jest
    .fn()
    .mockResolvedValue({ options: ['Установить окна', 'Изготовить кухню'] }),
}));

const mockedGetOptions = jest.mocked(getQuoteFormOptions);

const DRAFT_KEY = 'form-draft:quote';
const OPTIONS = ['Установить окна', 'Изготовить кухню', 'Застеклить балкон'];

beforeEach(() => {
  sessionStorage.clear();
  mockedGetOptions.mockClear();
});

const settle = () =>
  act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      })
  );

/** sent — принята ли заявка (как в контексте форм: true после успешного запроса) */
const renderForm = async (sent = true, options: string[] | undefined = OPTIONS) => {
  const onSubmit = jest.fn().mockResolvedValue(sent);
  const view = render(<QuoteForm options={options} onSubmit={onSubmit} />);
  await settle();
  return { onSubmit, view };
};

const option = (name: string) => screen.getByRole('checkbox', { name });
const customInput = () => screen.getByRole('textbox', { name: 'Свой вариант' });
const nextButton = () => screen.getByRole('button', { name: 'Далее' });
const nameInput = () => screen.getByRole('textbox', { name: 'Имя' });
const phoneInput = () => screen.getByRole('textbox', { name: 'Телефон' });
const checkbox = () => screen.getByRole('checkbox');
const submitButton = () => screen.getByRole('button', { name: 'Отправить заявку' });
const form = () => submitButton().closest('form')!;

/** Выбрать позицию, при желании — свой вариант, и перейти к контактам */
const goToContacts = async (withCustom = false) => {
  const user = userEvent.setup();
  await user.click(option('Установить окна'));
  if (withCustom) {
    await user.type(customInput(), 'Панели');
  }
  await user.click(nextButton());
};

/** Заполнить обязательное на втором шаге, кроме согласия */
const fillContacts = () => {
  fireEvent.change(nameInput(), { target: { value: 'Анна' } });
  fireEvent.change(phoneInput(), { target: { value: '+7 (921) 555-12-34' } });
};

describe('QuoteForm', () => {
  it('первый шаг: позиции плитками и свой вариант; без кнопки «Отмена»', async () => {
    await renderForm();

    for (const name of OPTIONS) expect(option(name)).not.toBeChecked();
    expect(customInput()).toHaveValue('');
    expect(nextButton()).toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByRole('button', { name: 'Отмена' })).not.toBeInTheDocument();
    // Список передан — за вариантами на сервер не ходим
    expect(mockedGetOptions).not.toHaveBeenCalled();
  });

  it('варианты без списка приходят с сервера', async () => {
    render(<QuoteForm options={undefined} onSubmit={jest.fn().mockResolvedValue(true)} />);
    expect(await screen.findByRole('checkbox', { name: 'Установить окна' })).toBeInTheDocument();
    expect(await screen.findByRole('checkbox', { name: 'Изготовить кухню' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Застеклить балкон' })).not.toBeInTheDocument();
  });

  it('«Далее» без выбора: подсказка и курсор — в первую позицию', async () => {
    const { onSubmit } = await renderForm();

    fireEvent.click(nextButton());

    expect(screen.getByRole('alert')).toHaveTextContent('Выберите хотя бы одну позицию');
    expect(option('Установить окна')).toHaveFocus();
    expect(screen.queryByRole('textbox', { name: 'Имя' })).not.toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('свой вариант тоже открывает дорогу ко второму шагу', async () => {
    await renderForm();
    const user = userEvent.setup();

    await user.type(customInput(), 'Панели');
    expect(nextButton()).not.toHaveAttribute('aria-disabled');
    await user.click(nextButton());

    expect(nameInput()).toBeInTheDocument();
    expect(screen.getByText('Свой вариант: Панели')).toBeInTheDocument();
  });

  it('«Назад» возвращает к выбору, ничего не отправляя и не теряя выбранное', async () => {
    const { onSubmit } = await renderForm();
    await goToContacts(true);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Назад' }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(option('Установить окна')).toBeChecked();
    expect(customInput()).toHaveValue('Панели');
  });

  it('второй шаг напоминает, что выбрано; попытка отправить пустое — подсказки', async () => {
    const { onSubmit } = await renderForm();
    await goToContacts();

    expect(screen.getByText('Выбрано:')).toBeInTheDocument();
    expect(screen.getByText('Установить окна')).toBeInTheDocument();
    expect(submitButton()).toHaveAttribute('aria-disabled', 'true');

    fireEvent.click(submitButton());

    expect(onSubmit).not.toHaveBeenCalled();
    expect(nameInput()).toHaveAccessibleDescription('Укажите имя');
    expect(phoneInput()).toHaveAccessibleDescription('Укажите номер телефона');
    expect(nameInput()).toHaveFocus();
    expect(screen.getByRole('alert')).toHaveTextContent('Подтвердите согласие');
  });

  it('выбранное и контакты уходят в заявку', async () => {
    const { onSubmit } = await renderForm();
    await goToContacts(true);

    fillContacts();
    fireEvent.click(checkbox());
    expect(submitButton()).not.toHaveAttribute('aria-disabled');

    fireEvent.submit(form());

    expect(onSubmit).toHaveBeenCalledWith({
      selectedOptions: ['Установить окна'],
      customOption: 'Панели',
      name: 'Анна',
      phone: '+7 (921) 555-12-34',
      email: '',
      address: '',
      comment: '',
    });
  });

  it('выбор и контакты переживают закрытие модалки — открывается сразу второй шаг', async () => {
    const { view } = await renderForm();
    await goToContacts(true);
    fillContacts();

    view.unmount();
    await renderForm();

    expect(nameInput()).toHaveValue('Анна');
    expect(screen.getByText('Установить окна')).toBeInTheDocument();
    expect(screen.getByText('Свой вариант: Панели')).toBeInTheDocument();
    // Согласие дают заново
    expect(checkbox()).not.toBeChecked();
    expect(submitButton()).toHaveAttribute('aria-disabled', 'true');
  });

  it('позиции из черновика, которых нет в списке, не подставляются', async () => {
    sessionStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({ selectedOptions: JSON.stringify(['Установить окна', 'Старая позиция']) })
    );

    await renderForm();

    expect(option('Установить окна')).toBeChecked();
    // Без контактов — на первом шаге
    expect(screen.queryByRole('textbox', { name: 'Имя' })).not.toBeInTheDocument();
  });

  it('после успешной отправки черновик очищается; после ошибки — остаётся', async () => {
    const sent = await renderForm(true);
    await goToContacts();
    fillContacts();
    fireEvent.click(checkbox());
    fireEvent.submit(form());
    await waitFor(() => expect(sent.onSubmit).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull());
    sent.view.unmount();

    const failed = await renderForm(false);
    await goToContacts();
    fillContacts();
    fireEvent.click(checkbox());
    fireEvent.submit(form());
    await waitFor(() => expect(failed.onSubmit).toHaveBeenCalledTimes(1));
    await settle();
    expect(JSON.parse(sessionStorage.getItem(DRAFT_KEY)!)).toMatchObject({ name: 'Анна' });
  });
});
