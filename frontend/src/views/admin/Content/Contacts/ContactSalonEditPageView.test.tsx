/**
 * Форма салона в админке — режим работы: стандартный (с подсказкой из подвала) и временные
 * периоды. Данные и сохранение — заглушки API, «сегодня» — фиксированная дата, чтобы статус
 * периода не зависел от дня запуска теста.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { ReactNode } from 'react';

import type { ContactSalonInfo } from '@/shared/lib/contacts';

import { ContactSalonEditPageView } from './ContactSalonEditPageView';

// Объявление функцией: jest поднимает jest.mock выше остальных строк, фабрика должна видеть её сразу
function mockCssProxy() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

jest.mock('./ContactsAdminPage.module.css', mockCssProxy);
jest.mock('@/shared/ui/admin/AdminFormMessage/AdminFormMessage.module.css', mockCssProxy);

jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: jest.fn() }),
}));

jest.mock('next/link', () => {
  function MockLink({ href, children }: { href: string; children?: ReactNode }) {
    return <a href={href}>{children}</a>;
  }
  return MockLink;
});

/** Оболочка страницы настроек: только действия в шапке и содержимое */
jest.mock('@/views/admin/Settings/shared/SettingsSubPageView', () => ({
  SettingsSubPageView: ({
    children,
    headerActions,
  }: {
    children?: ReactNode;
    headerActions?: ReactNode;
  }) => (
    <div>
      {headerActions}
      {children}
    </div>
  ),
}));

// 3 июня 2027 — внутри периода «Отпуск» из тестового салона
jest.mock('@/shared/lib/effective-periods', () => ({
  ...jest.requireActual('@/shared/lib/effective-periods'),
  getMoscowTodayIso: () => '2027-06-03',
}));

const mockGetAdminContactSalon = jest.fn();
const mockUpdateAdminContactSalon = jest.fn();
const mockCreateAdminContactSalon = jest.fn();
jest.mock('@/shared/api/contacts', () => ({
  getAdminContactSalon: (...args: unknown[]) => mockGetAdminContactSalon(...args),
  updateAdminContactSalon: (...args: unknown[]) => mockUpdateAdminContactSalon(...args),
  createAdminContactSalon: (...args: unknown[]) => mockCreateAdminContactSalon(...args),
  uploadContactPhoto: jest.fn(),
}));

const mockGetFooterWorkingHours = jest.fn();
jest.mock('@/shared/api/home', () => ({
  getFooterWorkingHours: () => mockGetFooterWorkingHours(),
}));

/** Салон из админки: режим как заполнено (null — берётся общий), все временные периоды. */
const salon: ContactSalonInfo = {
  id: 's1',
  name: 'Салон на Ленина',
  address: 'г. Мурманск, ул. Ленина, 1',
  phone: null,
  images: [],
  sortOrder: 0,
  isPublished: true,
  managers: [],
  workingHours: { weekdays: 'пн-пт: 10-20', saturday: null, sunday: null },
  temporaryWorkingHours: [
    {
      title: 'Отпуск',
      dateFrom: '2027-06-01',
      dateTo: '2027-06-08',
      weekdays: 'пн-пт: 10-14',
      saturday: null,
      sunday: null,
      active: true,
    },
  ],
};

const generalHours = {
  weekdays: 'пн-пт: 11-19',
  saturday: 'сб: 12-16',
  sunday: 'вс: выходной',
};

beforeEach(() => {
  mockGetAdminContactSalon.mockReset().mockResolvedValue(salon);
  mockUpdateAdminContactSalon.mockReset().mockResolvedValue(salon);
  mockCreateAdminContactSalon.mockReset();
  mockGetFooterWorkingHours.mockReset().mockResolvedValue(generalHours);
});

function submitForm() {
  fireEvent.submit(document.getElementById('contact-salon-form') as HTMLFormElement);
}

describe('ContactSalonEditPageView — режим работы', () => {
  it('стандартный режим — из салона; в пустых полях подсказка, какая строка общего режима покажется на сайте', async () => {
    render(<ContactSalonEditPageView salonId="s1" />);

    // Первый ряд полей — стандартный режим салона, второй — строки временного периода
    const weekdays = await screen.findAllByLabelText('Пн–Пт');
    expect(weekdays[0]).toHaveValue('пн-пт: 10-20');
    expect(
      screen.getByText(
        'Общий режим в подвале сайта: пн-пт: 11-19, сб: 12-16, вс: выходной. Оставьте строку пустой — на сайте покажется общая.'
      )
    ).toBeInTheDocument();

    const [standardSaturday, periodSaturday] = await screen.findAllByLabelText('Суббота');
    expect(standardSaturday).toHaveValue('');
    // Общий режим приходит отдельным запросом
    await waitFor(() => expect(standardSaturday).toHaveAttribute('placeholder', 'сб: 12-16'));
    // В строках периода пустая строка наследует строку стандартного режима салона
    expect(periodSaturday).toHaveAttribute('placeholder', 'сб: 12-16');
    expect(weekdays[1]).toHaveAttribute('placeholder', 'пн-пт: 10-20');
  });

  it('временный период — повод, даты и статус «Действует сейчас» по датам в форме', async () => {
    render(<ContactSalonEditPageView salonId="s1" />);

    expect(await screen.findByLabelText('Повод')).toHaveValue('Отпуск');
    expect(screen.getByLabelText('Действует с')).toHaveValue('2027-06-01');
    expect(screen.getByLabelText('По (включительно)')).toHaveValue('2027-06-08');
    expect(screen.getByText('Действует сейчас')).toBeInTheDocument();

    // Сдвинули начало на будущее — сегодня период уже не действует, и это видно до сохранения
    fireEvent.change(screen.getByLabelText('Действует с'), { target: { value: '2027-06-10' } });
    expect(screen.queryByText('Действует сейчас')).not.toBeInTheDocument();
  });

  it('сохраняет строки режима и временные периоды: пустое — null, пробелы по краям убраны', async () => {
    render(<ContactSalonEditPageView salonId="s1" />);
    const [standardSaturday] = await screen.findAllByLabelText('Суббота');
    fireEvent.change(standardSaturday, { target: { value: ' сб: 10-14 ' } });

    submitForm();

    await waitFor(() => expect(mockUpdateAdminContactSalon).toHaveBeenCalledTimes(1));
    expect(mockUpdateAdminContactSalon).toHaveBeenCalledWith('s1', {
      name: 'Салон на Ленина',
      address: 'г. Мурманск, ул. Ленина, 1',
      phone: null,
      images: [],
      sortOrder: 0,
      isPublished: true,
      managers: [],
      workingHours: { weekdays: 'пн-пт: 10-20', saturday: 'сб: 10-14', sunday: null },
      temporaryWorkingHours: [
        {
          title: 'Отпуск',
          dateFrom: '2027-06-01',
          dateTo: '2027-06-08',
          weekdays: 'пн-пт: 10-14',
          saturday: null,
          sunday: null,
        },
      ],
    });
  });

  it('период с началом позже окончания не сохраняется — сообщение об ошибке', async () => {
    render(<ContactSalonEditPageView salonId="s1" />);
    fireEvent.change(await screen.findByLabelText('Действует с'), {
      target: { value: '2027-06-10' },
    });

    submitForm();

    expect(
      await screen.findByText('Во временном режиме 1 дата начала периода позже даты окончания')
    ).toBeInTheDocument();
    expect(mockUpdateAdminContactSalon).not.toHaveBeenCalled();
  });

  it('новый салон: пустой режим сохраняется пустыми строками и без временных периодов', async () => {
    mockCreateAdminContactSalon.mockResolvedValue({ ...salon, id: 's2' });
    render(<ContactSalonEditPageView />);

    // Без данных салона подсказка — общий режим по умолчанию, как в подвале
    expect(screen.getByLabelText('Воскресенье')).toHaveAttribute('placeholder', 'вс: выходной');
    fireEvent.change(screen.getByLabelText('Пн–Пт'), { target: { value: 'пн-пт: 09-18' } });
    submitForm();

    await waitFor(() => expect(mockCreateAdminContactSalon).toHaveBeenCalledTimes(1));
    expect(mockCreateAdminContactSalon).toHaveBeenCalledWith(
      expect.objectContaining({
        workingHours: { weekdays: 'пн-пт: 09-18', saturday: null, sunday: null },
        temporaryWorkingHours: [],
      })
    );
  });
});
