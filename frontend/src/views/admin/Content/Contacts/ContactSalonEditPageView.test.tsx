/**
 * Форма салона в админке — режим работы: по графику офиса и менеджеров («Рабочие дни») или
 * вручную, работа в праздники, особые периоды, привязка менеджеров к сотрудникам (имя на сайте —
 * из аккаунта). Данные и сохранение — заглушки API, «сегодня» — фиксированная дата, чтобы статус
 * периода не зависел от дня запуска теста.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import type { ReactNode } from 'react';

import type {
  ContactEmployeeOption,
  ContactOfficeOption,
  ContactSalonInfo,
} from '@/shared/lib/contacts';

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
jest.mock('@/features/contacts/SalonSchedule/SalonSchedule.module.css', mockCssProxy);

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
const mockGetContactOfficeOptions = jest.fn();
const mockGetContactEmployeeOptions = jest.fn();
jest.mock('@/shared/api/contacts', () => ({
  getAdminContactSalon: (...args: unknown[]) => mockGetAdminContactSalon(...args),
  updateAdminContactSalon: (...args: unknown[]) => mockUpdateAdminContactSalon(...args),
  createAdminContactSalon: (...args: unknown[]) => mockCreateAdminContactSalon(...args),
  getContactOfficeOptions: () => mockGetContactOfficeOptions(),
  getContactEmployeeOptions: () => mockGetContactEmployeeOptions(),
  uploadContactPhoto: jest.fn(),
}));

const mockGetFooterWorkingHours = jest.fn();
jest.mock('@/shared/api/home', () => ({
  getFooterWorkingHours: () => mockGetFooterWorkingHours(),
}));

/** Салон из админки: режим по графику офиса, один менеджер привязан к сотруднику. */
const salon: ContactSalonInfo = {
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
  workingHours: { weekdays: null, saturday: null, sunday: null },
  temporaryWorkingHours: [
    {
      title: 'Отпуск',
      dateFrom: '2027-06-01',
      dateTo: '2027-06-08',
      weekdays: null,
      saturday: null,
      sunday: null,
      active: true,
    },
    {
      // Прошедший период — остаётся в форме, но не показывается в предпросмотре сайта
      title: 'Ремонт',
      dateFrom: '2027-01-05',
      dateTo: '2027-01-09',
      weekdays: null,
      saturday: null,
      sunday: null,
      active: false,
    },
  ],
  today: null,
  nextOpenAt: null,
  holidays: [],
  schedule: { weeklyLines: ['пн-пт: 9-18', 'сб-вс: выходной'], deviations: [] },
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
        workDayTrackingEnabled: true,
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
};

const offices: ContactOfficeOption[] = [
  {
    id: 'o1',
    name: 'Офис на Книповича',
    address: 'ул. Книповича, 24',
    weeklyLines: ['пн-пт: 9-18', 'сб-вс: выходной'],
  },
  { id: 'o2', name: 'Офис на Ленина', address: null, weeklyLines: ['пн-сб: 10-20'] },
];

const employees: ContactEmployeeOption[] = [
  {
    id: 'u1',
    firstName: 'Анна',
    lastName: 'Иванова',
    name: 'Анна Иванова',
    officeName: 'Офис на Книповича',
    workDayTrackingEnabled: true,
  },
  // Имени в аккаунте нет — на сайте запасное имя; без офиса — по графику офиса салона;
  // учёт времени выключен — на график салона не влияет, пока есть менеджер с учётом
  {
    id: 'u2',
    firstName: null,
    lastName: 'Сидоров',
    name: 'Сидоров',
    officeName: null,
    workDayTrackingEnabled: false,
  },
];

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
  mockGetContactOfficeOptions.mockReset().mockResolvedValue(offices);
  mockGetContactEmployeeOptions.mockReset().mockResolvedValue(employees);
});

/** Дождаться, когда салон и справочники (офисы, сотрудники, общий режим) загружены и отрисованы. */
async function renderReady(salonId?: string) {
  render(<ContactSalonEditPageView salonId={salonId} />);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function submitForm() {
  fireEvent.submit(document.getElementById('contact-salon-form') as HTMLFormElement);
}

describe('ContactSalonEditPageView — способ задания режима', () => {
  it('по графику: выбранный офис, его недельный график и работа в праздники; ручных строк нет', async () => {
    await renderReady('s1');

    expect(screen.getByRole('radio', { name: 'По графику офиса и менеджеров' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Вручную' })).not.toBeChecked();

    const office = screen.getByLabelText('Офис');
    expect(office).toHaveValue('o1');
    // «Не выбран» и два офиса
    expect(within(office as HTMLElement).getAllByRole('option')).toHaveLength(3);
    expect(screen.getByText('График офиса: пн-пт: 9-18 · сб-вс: выходной.')).toBeInTheDocument();
    expect(screen.getByLabelText('Салон работает в праздничные дни')).not.toBeChecked();

    // Строки режима — только в карточках особых периодов, с подсказкой «закрыто»
    const periodFields = screen.getAllByLabelText('Пн–Пт');
    expect(periodFields).toHaveLength(2);
    expect(periodFields[0]).toHaveAttribute('placeholder', 'закрыто');
    expect(
      screen.getByText(/Пустая строка периода — салон закрыт в этот день/)
    ).toBeInTheDocument();
  });

  it('офис не выбран — предупреждение, каким режимом салон показан на сайте', async () => {
    mockGetAdminContactSalon.mockResolvedValue({ ...salon, office: null });
    await renderReady('s1');

    expect(screen.getByLabelText('Офис')).toHaveValue('');
    expect(
      screen.getByText(
        'Офис не выбран — на сайте показывается общий режим из подвала: пн-пт: 11-19, сб: 12-16, вс: выходной. Без привязанных менеджеров салон работает по нему.'
      )
    ).toBeInTheDocument();
  });

  it('вручную: строки режима с подсказкой из подвала вместо пустых, выбора офиса нет', async () => {
    await renderReady('s1');
    fireEvent.click(screen.getByRole('radio', { name: 'Вручную' }));

    expect(screen.queryByLabelText('Офис')).not.toBeInTheDocument();
    expect(
      screen.getByText(
        'Общий режим в подвале сайта: пн-пт: 11-19, сб: 12-16, вс: выходной. Оставьте строку пустой — на сайте покажется общая.'
      )
    ).toBeInTheDocument();
    // Первый ряд полей — ручной режим салона, дальше — строки особых периодов
    const weekdays = screen.getAllByLabelText('Пн–Пт');
    expect(weekdays).toHaveLength(3);
    expect(weekdays[0]).toHaveValue('');
    expect(weekdays[0]).toHaveAttribute('placeholder', 'пн-пт: 11-19');
    // В строках периода пустая строка наследует строку режима салона (с подстановкой общего)
    expect(weekdays[1]).toHaveAttribute('placeholder', 'пн-пт: 11-19');
    expect(
      screen.getByText(/Пустая строка периода — как в стандартном режиме/)
    ).toBeInTheDocument();
  });
});

describe('ContactSalonEditPageView — особые периоды', () => {
  it('повод, даты и статус «Действует сейчас» по датам в форме', async () => {
    await renderReady('s1');

    const reasons = screen.getAllByLabelText('Повод');
    expect(reasons[0]).toHaveValue('Отпуск');
    expect(screen.getAllByLabelText('Действует с')[0]).toHaveValue('2027-06-01');
    expect(screen.getAllByLabelText('По (включительно)')[0]).toHaveValue('2027-06-08');
    expect(screen.getByText('Действует сейчас')).toBeInTheDocument();
    // Прошедший период остаётся в форме со своей пометкой
    expect(screen.getByText('Период закончился')).toBeInTheDocument();

    // Сдвинули начало на будущее — сегодня период уже не действует, и это видно до сохранения
    fireEvent.change(screen.getAllByLabelText('Действует с')[0] as HTMLElement, {
      target: { value: '2027-06-10' },
    });
    expect(screen.queryByText('Действует сейчас')).not.toBeInTheDocument();
  });

  it('период с началом позже окончания не сохраняется — сообщение об ошибке', async () => {
    await renderReady('s1');
    fireEvent.change(screen.getAllByLabelText('Действует с')[0] as HTMLElement, {
      target: { value: '2027-06-10' },
    });

    submitForm();

    expect(
      await screen.findByText('Во временном режиме 1 дата начала периода позже даты окончания')
    ).toBeInTheDocument();
    expect(mockUpdateAdminContactSalon).not.toHaveBeenCalled();
  });
});

describe('ContactSalonEditPageView — менеджеры', () => {
  it('привязка к сотруднику: на сайте имя из аккаунта, без фамилии; без привязки — как введено', async () => {
    await renderReady('s1');

    const accounts = screen.getAllByLabelText('Аккаунт сотрудника');
    expect(accounts[0]).toHaveValue('u1');
    expect(accounts[1]).toHaveValue('');

    const names = screen.getAllByLabelText('Имя на сайте');
    expect(names[0]).toHaveValue('Иванова');
    expect(names[0]).toHaveAttribute('placeholder', 'не нужно — на сайте «Анна»');
    expect(names[1]).toHaveValue('Пётр');
    expect(names[1]).toHaveAttribute('placeholder', 'Имя менеджера');

    expect(
      screen.getByText(
        'На сайте: Анна. Учёт времени включён — график салона на сайте считается по расписанию этого сотрудника.'
      )
    ).toBeInTheDocument();
    // В салоне есть менеджер с учётом времени — менеджер без привязки на график не влияет
    expect(
      screen.getByText(
        'Без привязки: на сайте — только имя и контакты. На график салона не влияет — он считается по менеджерам с включённым учётом времени.'
      )
    ).toBeInTheDocument();
  });

  it('подсказка про офис, имя сотрудника и учёт времени при смене привязки', async () => {
    await renderReady('s1');

    fireEvent.change(screen.getAllByLabelText('Аккаунт сотрудника')[1] as HTMLElement, {
      target: { value: 'u2' },
    });

    // У Анны учёт включён — расписание Сидорова без учёта на график салона не влияет
    expect(
      screen.getByText(
        'У сотрудника не заполнено имя — на сайте покажется имя, введённое вручную. Без офиса в «Рабочих днях» — работает по графику офиса салона. Учёт времени выключен — на график салона на сайте не влияет.'
      )
    ).toBeInTheDocument();
    expect(screen.getAllByLabelText('Имя на сайте')[1]).toHaveAttribute(
      'placeholder',
      'Имя менеджера'
    );
  });

  it('учёта времени нет ни у одного менеджера — подсказка: салон считается по всем', async () => {
    await renderReady('s1');

    const accounts = screen.getAllByLabelText('Аккаунт сотрудника');
    fireEvent.change(accounts[0] as HTMLElement, { target: { value: '' } });
    fireEvent.change(accounts[1] as HTMLElement, { target: { value: 'u2' } });

    expect(
      screen.getByText(
        'У сотрудника не заполнено имя — на сайте покажется имя, введённое вручную. Без офиса в «Рабочих днях» — работает по графику офиса салона. Учёт времени выключен. Пока он выключен у всех менеджеров, график салона на сайте считается по всем менеджерам.'
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Без привязки: на сайте — только имя и контакты, считается работающим по графику офиса.'
      )
    ).toBeInTheDocument();
  });

  it('менеджер без имени и без привязки не сохраняется — сообщение об ошибке', async () => {
    await renderReady('s1');
    fireEvent.click(screen.getByRole('button', { name: '+ Добавить менеджера' }));
    submitForm();

    expect(
      await screen.findByText(
        'У менеджера 3 не заполнено имя. Привяжите сотрудника или укажите имя вручную.'
      )
    ).toBeInTheDocument();
    expect(mockUpdateAdminContactSalon).not.toHaveBeenCalled();
  });
});

describe('ContactSalonEditPageView — сохранение и предпросмотр', () => {
  it('сохраняет способ режима, офис, работу в праздники и привязки менеджеров', async () => {
    await renderReady('s1');
    fireEvent.click(screen.getByLabelText('Салон работает в праздничные дни'));
    submitForm();

    await waitFor(() => expect(mockUpdateAdminContactSalon).toHaveBeenCalledTimes(1));
    expect(mockUpdateAdminContactSalon).toHaveBeenCalledWith('s1', {
      name: 'Салон на Ленина',
      address: 'г. Мурманск, ул. Ленина, 1',
      phone: null,
      images: [],
      sortOrder: 0,
      isPublished: true,
      managers: [
        {
          name: 'Иванова',
          userId: 'u1',
          phone: null,
          email: null,
          responsibilities: null,
          photoUrl: null,
          sortOrder: 0,
        },
        {
          name: 'Пётр',
          userId: null,
          phone: null,
          email: null,
          responsibilities: null,
          photoUrl: null,
          sortOrder: 1,
        },
      ],
      workingHoursMode: 'OFFICE',
      officeId: 'o1',
      workOnHolidays: true,
      workingHours: { weekdays: null, saturday: null, sunday: null },
      temporaryWorkingHours: [
        {
          title: 'Отпуск',
          dateFrom: '2027-06-01',
          dateTo: '2027-06-08',
          weekdays: null,
          saturday: null,
          sunday: null,
        },
        {
          title: 'Ремонт',
          dateFrom: '2027-01-05',
          dateTo: '2027-01-09',
          weekdays: null,
          saturday: null,
          sunday: null,
        },
      ],
    });
  });

  it('новый салон: по графику по умолчанию, офис не выбран, менеджеров нет', async () => {
    mockCreateAdminContactSalon.mockResolvedValue({ ...salon, id: 's2' });
    await renderReady();

    expect(screen.getByRole('radio', { name: 'По графику офиса и менеджеров' })).toBeChecked();
    expect(screen.queryByLabelText('Пн–Пт')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Аккаунт сотрудника')).not.toBeInTheDocument();
    expect(
      screen.getByText(
        'Офис не выбран — на сайте показывается общий режим из подвала: пн-пт: 11-19, сб: 12-16, вс: выходной. Без привязанных менеджеров салон работает по нему.'
      )
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Название салона *'), { target: { value: 'Новый' } });
    fireEvent.change(screen.getByLabelText('Адрес *'), { target: { value: 'ул. Новая, 1' } });
    submitForm();

    await waitFor(() => expect(mockCreateAdminContactSalon).toHaveBeenCalledTimes(1));
    expect(mockCreateAdminContactSalon).toHaveBeenCalledWith(
      expect.objectContaining({
        workingHoursMode: 'OFFICE',
        officeId: null,
        workOnHolidays: false,
        managers: [],
        temporaryWorkingHours: [],
      })
    );
  });

  it('предпросмотр сайта — по сохранённым данным: действующий период вместо графика, без прошедших', async () => {
    await renderReady('s1');

    const heading = screen.getByRole('heading', { name: 'Как это выглядит на сайте' });
    const preview = heading.parentElement as HTMLElement;
    // В режиме по офису пустые строки периода — салон закрыт; недельный график не показывается
    expect(within(preview).queryByText('График работы салона:')).not.toBeInTheDocument();
    expect(within(preview).getByRole('list', { name: 'Примечание' })).toHaveTextContent(
      'Салон закрыт до 8 июня 2027 — Отпуск'
    );
    expect(within(preview).queryByText(/Ремонт/)).not.toBeInTheDocument();
  });

  it('предпросмотр: без действующего периода — недельный график; будущий период — в примечании за 10 дней', async () => {
    mockGetAdminContactSalon.mockResolvedValue({
      ...salon,
      temporaryWorkingHours: [
        // Через неделю — попадёт в примечание на сайте
        {
          title: 'Ремонт',
          dateFrom: '2027-06-10',
          dateTo: '2027-06-10',
          weekdays: 'пн-пт: 10-15',
          saturday: null,
          sunday: null,
          active: false,
        },
        // Через месяц — на сайте пока не показывается
        {
          title: 'Отпуск',
          dateFrom: '2027-07-01',
          dateTo: '2027-07-05',
          weekdays: 'пн-пт: 10-15',
          saturday: null,
          sunday: null,
          active: false,
        },
      ],
    });
    await renderReady('s1');

    const heading = screen.getByRole('heading', { name: 'Как это выглядит на сайте' });
    const preview = heading.parentElement as HTMLElement;
    expect(within(preview).getByText('График работы салона:').closest('p')).toHaveTextContent(
      'График работы салона: пн-пт: 9-18 · сб-вс: выходной'
    );
    expect(within(preview).getByRole('list', { name: 'Примечание' })).toHaveTextContent(
      'Ремонт · 10 июня 2027: пн-пт: 10-15'
    );
    expect(within(preview).queryByText(/Отпуск/)).not.toBeInTheDocument();
  });

  it('предпросмотр как на сайте: пустые строки салона и периода заменяются общим режимом из подвала', async () => {
    mockGetAdminContactSalon.mockResolvedValue({
      ...salon,
      workingHoursMode: 'MANUAL',
      office: null,
      workingHours: { weekdays: 'пн-пт: 10-20', saturday: null, sunday: null },
      temporaryWorkingHours: [
        {
          title: 'Отпуск',
          dateFrom: '2027-06-01',
          dateTo: '2027-06-08',
          weekdays: null,
          saturday: null,
          sunday: null,
          active: true,
        },
      ],
      schedule: null,
    });
    await renderReady('s1');

    const heading = screen.getByRole('heading', { name: 'Как это выглядит на сайте' });
    const preview = heading.parentElement as HTMLElement;
    // В ручном режиме пустые строки периода наследуют строки режима салона (с общим режимом)
    expect(within(preview).getByText('График работы салона:').closest('p')).toHaveTextContent(
      'График работы салона: пн-пт: 10-20 · сб: 12-16 · вс: выходной'
    );
    expect(within(preview).getByRole('list', { name: 'Примечание' })).toHaveTextContent(
      'Отпуск — до 8 июня 2027'
    );
    expect(within(preview).queryByText(/Салон закрыт/)).not.toBeInTheDocument();
  });

  it('предпросмотр без офиса: недельный график — из строк салона с общим режимом', async () => {
    mockGetAdminContactSalon.mockResolvedValue({
      ...salon,
      office: null,
      workingHours: { weekdays: 'пн-пт: 10-20', saturday: null, sunday: null },
      temporaryWorkingHours: [],
      schedule: { weeklyLines: ['пн-пт: 10-20'], deviations: [] },
    });
    await renderReady('s1');

    const heading = screen.getByRole('heading', { name: 'Как это выглядит на сайте' });
    const preview = heading.parentElement as HTMLElement;
    expect(within(preview).getByText('График работы салона:').closest('p')).toHaveTextContent(
      'График работы салона: пн-пт: 10-20 · сб: 12-16 · вс: выходной'
    );
    expect(within(preview).queryByRole('list', { name: 'Примечание' })).not.toBeInTheDocument();
  });
});
