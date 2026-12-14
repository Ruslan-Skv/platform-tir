/**
 * «Запись на бесплатный замер»: обязательны имя, телефон и адрес, желаемая дата пилюлями
 * на семь дней, список «Интересующий товар», согласие на обработку данных. Попытка
 * отправить незаполненное показывает подсказки и ставит курсор в причину.
 * Стили-модули в jest не транслируются: имена классов — из заглушки, по ним видно
 * состояние (например подсветку согласия).
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { ReactNode } from 'react';

import { MeasurementForm } from './MeasurementForm';
import { getMeasurementDates } from './measurement-dates';

// Объявление функцией: jest поднимает jest.mock выше остальных строк, фабрика должна видеть её сразу
function mockCssProxy() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

jest.mock('./MeasurementForm.module.css', mockCssProxy);
jest.mock('../shared/FormField/FormField.module.css', mockCssProxy);
jest.mock('../shared/ChoiceChips/ChoiceChips.module.css', mockCssProxy);
jest.mock('../shared/FormSelect/FormSelect.module.css', mockCssProxy);

jest.mock('@/shared/api/forms', () => ({
  getMeasurementFormOptions: jest.fn().mockResolvedValue({ options: ['Мебель', 'Окна'] }),
}));

// Кнопки — простые: их стили и glow-эффект для этих тестов не нужны
jest.mock('@/shared/ui/Button', () => ({
  Button: ({
    children,
    type,
    onClick,
    disabled,
    ariaDisabled,
  }: {
    children: ReactNode;
    type?: 'button' | 'submit' | 'reset';
    onClick?: () => void;
    disabled?: boolean;
    ariaDisabled?: boolean;
  }) => (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-disabled={ariaDisabled || undefined}
    >
      {children}
    </button>
  ),
}));

// Поле согласия — как настоящее: <label> с обязательным чекбоксом и классом из аргумента
jest.mock('@/features/site-consent', () => ({
  SiteConsentField: ({
    checked,
    onChange,
    className,
  }: {
    checked: boolean;
    onChange: (checked: boolean) => void;
    className?: string;
  }) => (
    <label className={className}>
      <input
        type="checkbox"
        required
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      Я согласен(-на) на обработку персональных данных
    </label>
  ),
}));

const mockLayout = { isPhone: false };
jest.mock('@/shared/lib/hooks', () => ({
  usePhoneLayout: () => mockLayout.isPhone,
}));

const DRAFT_KEY = 'form-draft:measurement';

// Незаполненная заявка остаётся в хранилище вкладки — чтобы черновик одного теста не попадал в другой
beforeEach(() => {
  sessionStorage.clear();
});

/** Варианты товаров приходят асинхронно — дождаться их внутри act */
const settle = () =>
  act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      })
  );

/** sent — принята ли заявка (как в контексте форм: true после успешного запроса) */
const renderForm = async (isPhone = false, sent = true) => {
  mockLayout.isPhone = isPhone;
  const onSubmit = jest.fn().mockResolvedValue(sent);
  const view = render(<MeasurementForm onSubmit={onSubmit} />);
  await settle();
  return { onSubmit, view };
};

const nameInput = () => screen.getByRole('textbox', { name: 'Имя' });
const phoneInput = () => screen.getByRole('textbox', { name: 'Телефон' });
const addressInput = () => screen.getByRole('textbox', { name: /Адрес/ });
const checkbox = () => screen.getByRole('checkbox');
const submitButton = () => screen.getByRole('button', { name: /Записаться/ });
const productTrigger = () => screen.getByRole('button', { name: /Интересующий товар/ });
const dateRadios = () =>
  within(screen.getByRole('radiogroup', { name: 'Желаемая дата замера' })).getAllByRole('radio');
const form = () => submitButton().closest('form')!;

const fillRequired = () => {
  fireEvent.change(nameInput(), { target: { value: 'Анна' } });
  fireEvent.change(phoneInput(), { target: { value: '+7 (921) 555-12-34' } });
  fireEvent.change(addressInput(), { target: { value: 'Мурманск, ул. Ленина, 15' } });
};

describe('MeasurementForm', () => {
  it('на десктопе — семь дней начиная с сегодняшнего; без почты и кнопки «Отмена»', async () => {
    await renderForm(false);

    expect(screen.queryByRole('textbox', { name: /Email/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Отмена' })).not.toBeInTheDocument();

    const radios = dateRadios();
    expect(radios).toHaveLength(7);
    // Название варианта — полная дата («сегодня, среда, 16 декабря»), а не «ср» и «17»
    expect(radios.map((radio) => radio.getAttribute('aria-label'))).toEqual(
      getMeasurementDates().map((date) => date.longLabel)
    );

    expect(productTrigger()).toHaveTextContent('Не выбрано');
  });

  it('обязательны имя, телефон и адрес; желаемая дата — нет', async () => {
    await renderForm(false);

    expect(nameInput()).toHaveAttribute('required');
    expect(phoneInput()).toHaveAttribute('required');
    expect(addressInput()).toHaveAttribute('required');
    expect(dateRadios().some((radio) => radio.hasAttribute('required'))).toBe(false);
  });

  it('на телефоне поля даты нет, датой в заявку уходит «По согласованию»', async () => {
    const { onSubmit } = await renderForm(true);

    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();

    fillRequired();
    fireEvent.click(checkbox());
    fireEvent.click(submitButton());

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Анна',
          phone: '+7 (921) 555-12-34',
          address: 'Мурманск, ул. Ленина, 15',
          preferredDate: 'По согласованию',
        })
      )
    );
  });

  it('кнопка неактивна, пока не заполнены имя, телефон, адрес и согласие', async () => {
    await renderForm(false);
    expect(submitButton()).toHaveAttribute('aria-disabled', 'true');
    expect(submitButton()).not.toBeDisabled();

    fillRequired();
    expect(submitButton()).toHaveAttribute('aria-disabled', 'true');

    fireEvent.click(checkbox());
    expect(submitButton()).not.toHaveAttribute('aria-disabled');

    // Номер стал неверным — кнопка снова ждёт
    fireEvent.change(phoneInput(), { target: { value: '+7 (921) 555-12-' } });
    expect(submitButton()).toHaveAttribute('aria-disabled', 'true');
  });

  it('попытка отправить пустое: подсказки под полями, рамки красные, курсор — в имя', async () => {
    const { onSubmit } = await renderForm(false);
    // До попытки подсказок нет — того, кто ещё заполняет, не отвлекаем
    expect(screen.queryByText('Укажите имя')).not.toBeInTheDocument();

    fireEvent.click(submitButton());

    expect(onSubmit).not.toHaveBeenCalled();
    expect(nameInput()).toHaveAccessibleDescription('Укажите имя');
    expect(phoneInput()).toHaveAccessibleDescription('Укажите номер телефона');
    expect(addressInput()).toHaveAccessibleDescription('Укажите адрес объекта');
    expect(nameInput()).toHaveAttribute('aria-invalid', 'true');
    expect(nameInput().closest('[data-invalid]')).not.toBeNull();
    expect(nameInput()).toHaveFocus();
    // Без согласия — пояснение и подсветка строки согласия
    expect(screen.getByRole('alert')).toHaveTextContent('Подтвердите согласие');
    expect(checkbox().closest('label')).toHaveClass('consentAttention');
  });

  it('подсказка исчезает, а поле зеленеет, как только оно заполнено верно', async () => {
    const { onSubmit } = await renderForm(false);

    fireEvent.click(submitButton());
    expect(screen.getByText('Укажите номер телефона')).toBeInTheDocument();

    fireEvent.change(nameInput(), { target: { value: 'Анна' } });
    fireEvent.change(phoneInput(), { target: { value: '+7 (921) 555-12-' } });
    expect(screen.queryByText('Укажите имя')).not.toBeInTheDocument();
    expect(screen.getByText('Номер введён не полностью')).toBeInTheDocument();

    fireEvent.change(phoneInput(), { target: { value: '+7 (921) 555-12-34' } });
    expect(screen.queryByText('Номер введён не полностью')).not.toBeInTheDocument();
    expect(phoneInput()).not.toHaveAttribute('aria-invalid');
    expect(phoneInput().closest('[data-valid]')).not.toBeNull();

    fireEvent.change(addressInput(), { target: { value: 'Мурманск, ул. Ленина, 15' } });

    // Не готово всё равно — согласия нет; курсор теперь в чекбоксе
    fireEvent.click(submitButton());
    expect(onSubmit).not.toHaveBeenCalled();
    expect(checkbox()).toHaveFocus();

    fireEvent.click(checkbox());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(checkbox().closest('label')).not.toHaveClass('consentAttention');
  });

  it('повторный клик по выбранной дате снимает выбор; без даты — «По согласованию»', async () => {
    const { onSubmit } = await renderForm(false);
    const [third] = dateRadios().slice(2);

    fireEvent.click(third);
    expect(third).toBeChecked();

    fireEvent.click(third);
    expect(third).not.toBeChecked();
    expect(dateRadios().some((radio) => (radio as HTMLInputElement).checked)).toBe(false);

    fillRequired();
    fireEvent.click(checkbox());
    fireEvent.submit(form());

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ preferredDate: 'По согласованию' })
      )
    );
  });

  it('выбранная дата и товар из списка уходят в заявку', async () => {
    const user = userEvent.setup();
    const { onSubmit } = await renderForm(false);
    const expectedDate = getMeasurementDates()[2].value;

    fillRequired();
    fireEvent.change(addressInput(), { target: { value: 'Мурманск, ул. Ленина, 15' } });
    fireEvent.click(dateRadios()[2]);

    await user.click(productTrigger());
    await user.click(await screen.findByRole('option', { name: 'Мебель' }));
    await settle();
    // Список закрылся
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(productTrigger()).toHaveTextContent('Мебель');

    fireEvent.click(checkbox());
    fireEvent.submit(form());

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        address: 'Мурманск, ул. Ленина, 15',
        preferredDate: expectedDate,
        productType: 'Мебель',
      })
    );
  });

  it('товар в списке выбирается клавиатурой', async () => {
    const user = userEvent.setup();
    const { onSubmit } = await renderForm(false);

    act(() => {
      productTrigger().focus();
    });
    await user.keyboard('{ArrowDown}');
    await screen.findByRole('option', { name: 'Окна' });
    // со «Не выбрано» — к первому товару
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Enter}');
    await settle();

    expect(productTrigger()).toHaveTextContent('Мебель');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('незаполненная заявка переживает закрытие модалки; согласие — нет', async () => {
    const { view } = await renderForm(false);
    fillRequired();
    fireEvent.click(dateRadios()[3]);

    // Закрыл модалку, потом открыл снова
    view.unmount();
    await renderForm(false);

    expect(nameInput()).toHaveValue('Анна');
    expect(phoneInput()).toHaveValue('+7 (921) 555-12-34');
    expect(addressInput()).toHaveValue('Мурманск, ул. Ленина, 15');
    expect(dateRadios()[3]).toBeChecked();
    // Согласие дают заново при каждой отправке — кнопка ждёт его
    expect(checkbox()).not.toBeChecked();
    expect(submitButton()).toHaveAttribute('aria-disabled', 'true');
    // Подсказок нет: в этот раз ещё не пытался отправить
    expect(screen.queryByText('Подтвердите согласие')).not.toBeInTheDocument();
  });

  it('после успешной отправки черновик очищается — следующая заявка начинается с пустой формы', async () => {
    const { onSubmit, view } = await renderForm(false);
    fillRequired();
    fireEvent.click(checkbox());
    fireEvent.submit(form());

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull());

    view.unmount();
    await renderForm(false);
    expect(nameInput()).toHaveValue('');
  });

  it('сервер не принял заявку — введённое остаётся в черновике', async () => {
    const { onSubmit, view } = await renderForm(false, false);
    fillRequired();
    fireEvent.click(checkbox());
    fireEvent.submit(form());

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    await settle();
    expect(JSON.parse(sessionStorage.getItem(DRAFT_KEY)!)).toMatchObject({ name: 'Анна' });

    view.unmount();
    await renderForm(false);
    expect(nameInput()).toHaveValue('Анна');
  });

  it('пустая форма черновика не оставляет', async () => {
    const { view } = await renderForm(false);
    view.unmount();

    expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it('дата из старого черновика, которой уже нет в ряду, не подставляется', async () => {
    sessionStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({ name: 'Анна', phone: '+7 (921) 555-12-34', preferredDate: '2000-01-01' })
    );

    await renderForm(false);

    expect(nameInput()).toHaveValue('Анна');
    expect(dateRadios().some((radio) => (radio as HTMLInputElement).checked)).toBe(false);
  });
});
