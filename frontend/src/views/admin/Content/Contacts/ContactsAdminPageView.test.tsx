/**
 * Список салонов в админке: способ режима у каждого салона, статус на сегодня, менеджеры
 * с именами на сайте — и праздничные дни (общие для всех салонов; добавлять и удалять их
 * может только суперадмин). Данные — заглушки API.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import type { ReactNode } from 'react';

import type { ContactHoliday, ContactSalonInfo } from '@/shared/lib/contacts';

import { ContactsAdminPageView } from './ContactsAdminPageView';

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

jest.mock('next/link', () => {
  function MockLink({ href, children }: { href: string; children?: ReactNode }) {
    return <a href={href}>{children}</a>;
  }
  return MockLink;
});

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

/** Окно подтверждения — заглушка: сообщение и кнопки */
jest.mock('@/shared/ui/ConfirmModal', () => ({
  ConfirmModal: ({
    message,
    confirmText,
    onConfirm,
    onClose,
  }: {
    message: string;
    confirmText?: string;
    onConfirm: () => void;
    onClose: () => void;
  }) => (
    <div role="dialog" aria-label="Подтверждение">
      <p>{message}</p>
      <button type="button" onClick={onConfirm}>
        {confirmText}
      </button>
      <button type="button" onClick={onClose}>
        Отмена
      </button>
    </div>
  ),
}));

const mockUser = { role: 'ADMIN' };
jest.mock('@/features/auth', () => ({
  useAuth: () => ({ user: mockUser }),
}));

const mockGetAdminContactsPage = jest.fn();
const mockListAdminContactSalons = jest.fn();
const mockGetContactHolidays = jest.fn();
const mockCreateContactHoliday = jest.fn();
const mockDeleteContactHoliday = jest.fn();
jest.mock('@/shared/api/contacts', () => ({
  getAdminContactsPage: (...args: unknown[]) => mockGetAdminContactsPage(...args),
  listAdminContactSalons: (...args: unknown[]) => mockListAdminContactSalons(...args),
  getContactHolidays: (...args: unknown[]) => mockGetContactHolidays(...args),
  createContactHoliday: (...args: unknown[]) => mockCreateContactHoliday(...args),
  deleteContactHoliday: (...args: unknown[]) => mockDeleteContactHoliday(...args),
  updateAdminContactsPage: jest.fn(),
  deleteAdminContactSalon: jest.fn(),
}));

const salons: ContactSalonInfo[] = [
  {
    id: 's1',
    name: 'Салон на Ленина',
    address: 'г. Мурманск, ул. Ленина, 1',
    phone: null,
    images: [],
    sortOrder: 0,
    isPublished: true,
    workingHoursMode: 'OFFICE',
    office: { id: 'o1', name: 'Офис на Книповича' },
    workOnHolidays: false,
    workingHours: null,
    temporaryWorkingHours: [],
    today: {
      date: '2027-06-03',
      isOpen: true,
      opensAt: '2027-06-03T06:00:00.000Z',
      closesAt: '2027-06-03T15:00:00.000Z',
      closedKind: null,
      holidayTitle: null,
      managers: [],
    },
    nextOpenAt: null,
    holidays: [],
    schedule: null,
    managers: [
      {
        id: 'm1',
        name: 'Иванова',
        displayName: 'Анна',
        phone: null,
        email: null,
        responsibilities: null,
        photoUrl: null,
        sortOrder: 0,
        employee: {
          id: 'u1',
          firstName: 'Анна',
          lastName: 'Иванова',
          officeName: 'Офис на Книповича',
        },
      },
      {
        id: 'm2',
        name: 'Пётр',
        displayName: 'Пётр',
        phone: null,
        email: null,
        responsibilities: null,
        photoUrl: null,
        sortOrder: 1,
        employee: null,
      },
    ],
  },
  {
    id: 's2',
    name: 'Салон «Победа»',
    address: 'г. Мурманск, пр-т Ленина, д. 10',
    phone: null,
    images: [],
    sortOrder: 1,
    isPublished: true,
    workingHoursMode: 'MANUAL',
    office: null,
    workOnHolidays: false,
    workingHours: { weekdays: 'пн-пт: 10-20', saturday: null, sunday: null },
    temporaryWorkingHours: [],
    today: {
      date: '2027-06-03',
      isOpen: false,
      opensAt: null,
      closesAt: null,
      closedKind: 'holiday',
      holidayTitle: 'День города',
      managers: [],
    },
    nextOpenAt: null,
    holidays: [],
    schedule: null,
    managers: [],
  },
];

const holidays: ContactHoliday[] = [
  { id: 'h1', title: 'Новый год', dateFrom: '2028-01-01', dateTo: '2028-01-07' },
  { id: 'h2', title: null, dateFrom: '2027-06-12', dateTo: '2027-06-12' },
];

beforeEach(() => {
  mockUser.role = 'ADMIN';
  mockGetAdminContactsPage.mockReset().mockResolvedValue({
    pageTitle: 'Контакты',
    introText: null,
    isPublished: true,
  });
  mockListAdminContactSalons.mockReset().mockResolvedValue(salons);
  mockGetContactHolidays.mockReset().mockResolvedValue(holidays);
  mockCreateContactHoliday.mockReset().mockResolvedValue({});
  mockDeleteContactHoliday.mockReset().mockResolvedValue(undefined);
});

function holidaysSection(): HTMLElement {
  return screen.getByRole('heading', { name: 'Праздничные дни' }).parentElement as HTMLElement;
}

describe('ContactsAdminPageView — салоны', () => {
  it('у каждого салона: способ режима, часы на сегодня и менеджеры с именами на сайте', async () => {
    render(<ContactsAdminPageView />);

    expect(
      await screen.findByText('Режим: по графику офиса «Офис на Книповича»')
    ).toBeInTheDocument();
    expect(screen.getByText('Сегодня: 9:00–18:00')).toBeInTheDocument();
    expect(
      screen.getByText('Менеджеры: Иванова Анна → на сайте «Анна», Пётр (без привязки)')
    ).toBeInTheDocument();
    expect(screen.getByText('Режим: вручную: пн-пт: 10-20')).toBeInTheDocument();
    // Закрытый день — с причиной
    expect(screen.getByText('Сегодня: закрыто — Праздник: День города')).toBeInTheDocument();
  });
});

describe('ContactsAdminPageView — праздничные дни', () => {
  it('список праздников вперёд с датами и пояснением', async () => {
    render(<ContactsAdminPageView />);

    const heading = await screen.findByRole('heading', { name: 'Праздничные дни' });
    const items = within(heading.parentElement as HTMLElement).getByRole('list', {
      name: 'Праздничные дни',
    });
    expect(items.textContent).toContain('Новый год');
    expect(items.textContent).toContain('1–7 января — салоны закрыты');
    // Без названия — «Праздничный день»
    expect(items.textContent).toContain('Праздничный день');
    expect(items.textContent).toContain('12 июня — салоны закрыты');
  });

  it('не суперадмин: праздники видны, но удалять и добавлять их нельзя', async () => {
    render(<ContactsAdminPageView />);

    const section = await waitFor(() => {
      const element = holidaysSection();
      expect(within(element).getByRole('list')).toBeInTheDocument();
      return element;
    });
    expect(within(section).queryByRole('button', { name: 'Удалить' })).not.toBeInTheDocument();
    expect(
      within(section).queryByRole('button', { name: '+ Добавить праздник' })
    ).not.toBeInTheDocument();
    expect(
      within(section).getByText(
        'Добавлять и удалять праздничные дни может только суперадминистратор.'
      )
    ).toBeInTheDocument();
  });

  it('суперадмин добавляет праздник — период уходит в «Рабочие дни», список обновляется', async () => {
    mockUser.role = 'SUPER_ADMIN';
    render(<ContactsAdminPageView />);

    const section = await waitFor(() => {
      const element = holidaysSection();
      expect(
        within(element).getByRole('button', { name: '+ Добавить праздник' })
      ).toBeInTheDocument();
      return element;
    });
    fireEvent.change(within(section).getByLabelText('Название'), {
      target: { value: ' День металлурга ' },
    });
    fireEvent.change(within(section).getByLabelText('С'), { target: { value: '2027-07-18' } });
    fireEvent.change(within(section).getByLabelText('По (включительно)'), {
      target: { value: '2027-07-19' },
    });
    fireEvent.submit(within(section).getByLabelText('Название').closest('form') as HTMLElement);

    await waitFor(() =>
      expect(mockCreateContactHoliday).toHaveBeenCalledWith({
        title: 'День металлурга',
        dateFrom: '2027-07-18',
        dateTo: '2027-07-19',
      })
    );
    // Список перечитан
    await waitFor(() => expect(mockGetContactHolidays).toHaveBeenCalledTimes(2));
  });

  it('суперадмин удаляет праздник после подтверждения', async () => {
    mockUser.role = 'SUPER_ADMIN';
    render(<ContactsAdminPageView />);

    const section = await waitFor(() => {
      const element = holidaysSection();
      expect(within(element).getAllByRole('button', { name: 'Удалить' })).toHaveLength(2);
      return element;
    });
    fireEvent.click(within(section).getAllByRole('button', { name: 'Удалить' })[0] as HTMLElement);

    const confirm = await screen.findByRole('dialog', { name: 'Подтверждение' });
    expect(confirm.textContent).toContain('«Новый год» (1–7 января)');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Удалить' }));

    await waitFor(() => expect(mockDeleteContactHoliday).toHaveBeenCalledWith('h1'));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Подтверждение' })).not.toBeInTheDocument()
    );
  });

  it('даты праздника перепутаны — сообщение, запрос не отправлен', async () => {
    mockUser.role = 'SUPER_ADMIN';
    render(<ContactsAdminPageView />);

    const section = await waitFor(() => {
      const element = holidaysSection();
      expect(within(element).getByLabelText('С')).toBeInTheDocument();
      return element;
    });
    fireEvent.change(within(section).getByLabelText('С'), { target: { value: '2027-07-19' } });
    fireEvent.change(within(section).getByLabelText('По (включительно)'), {
      target: { value: '2027-07-18' },
    });
    fireEvent.submit(within(section).getByLabelText('С').closest('form') as HTMLElement);

    expect(
      await screen.findByText('Дата начала праздника позже даты окончания')
    ).toBeInTheDocument();
    expect(mockCreateContactHoliday).not.toHaveBeenCalled();
  });
});
